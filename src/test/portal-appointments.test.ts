import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  appointmentChanges,
  candidateSlots,
  clinicDate,
  clinicInstant,
} from "@/lib/portal-appointments";
import { savePortalBooking, savePortalAppointmentChange } from "@/lib/portal-appointments.server";
import type { AppRole } from "@/lib/portal-types";

const clinic = {
  name: "Fictional Hospital",
  timezone: "Asia/Kolkata",
  opensAt: "09:00",
  closesAt: "17:00",
  workingDays: [1, 2, 3, 4, 5],
  languages: ["English"],
};
const now = new Date("2026-12-21T04:10:00Z"); // 09:40 IST, Monday
it("uses clinic-local weekday and time rather than the visitor timezone", () => {
  expect(clinicDate(new Date("2026-12-20T20:00:00Z"), clinic.timezone)).toBe("2026-12-21");
  const slots = candidateSlots(clinic, "2026-12-21", 30, now);
  expect(slots[0]).toEqual({ label: "10:00", startsAt: "2026-12-21T04:30:00.000Z" });
  expect(slots.at(-1)?.label).toBe("16:30");
  expect(candidateSlots(clinic, "2026-12-26", 30, now)).toEqual([]);
  expect(candidateSlots(clinic, "2026-12-20", 30, now)).toEqual([]);
  expect(candidateSlots(clinic, "2027-12-22", 30, now)).toEqual([]);
});
it("honours practitioner duration and rejects invalid configuration", () => {
  const slots = candidateSlots(clinic, "2026-12-22", 60, now);
  expect(slots).toHaveLength(8);
  expect(slots.at(-1)?.label).toBe("16:00");
  expect(candidateSlots(clinic, "2026-12-22", 0, now)).toEqual([]);
  expect(candidateSlots({ ...clinic, timezone: "invalid" }, "2026-12-22", 30, now)).toEqual([]);
  expect(clinicInstant("2027-03-14", "02:30", "America/New_York")).toBeNull();
});
it("limits status actions to the authorised roles and supported states", () => {
  for (const role of ["patient", "operations_staff", "administrator"] as const) {
    expect(appointmentChanges(role, "scheduled")).toEqual(["confirmed", "cancelled"]);
    expect(appointmentChanges(role, "confirmed")).toEqual(["cancelled"]);
    expect(appointmentChanges(role, "completed")).toEqual([]);
    expect(appointmentChanges(role, "waiting")).toEqual([]);
  }
  expect(appointmentChanges("doctor", "scheduled")).toEqual([]);
  expect(appointmentChanges("management", "scheduled")).toEqual([]);
});

const booking = {
  organizationId: "hospital-a",
  patientId: "patient-a",
  practitionerId: "doctor-a",
  startsAt: "2026-12-21T04:30:00Z",
  type: "Consultation",
};
const change = {
  organizationId: booking.organizationId,
  appointmentId: "appt-a",
  status: "confirmed" as const,
};
function database({
  role = "operations_staff",
  fictional = true,
  appointmentOrg = "hospital-a",
  status = "scheduled",
  memberOrg = "hospital-a",
}: {
  role?: AppRole | null;
  fictional?: boolean;
  appointmentOrg?: string;
  status?: string;
  memberOrg?: string;
} = {}) {
  const checks: { table: string; filters: Record<string, unknown> }[] = [];
  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {};
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((key: string, value: unknown) => {
        filters[key] = value;
        return chain;
      }),
      maybeSingle: vi.fn(async () => {
        checks.push({ table, filters });
        const data =
          table === "organization_memberships"
            ? role &&
              filters["organization_id"] === memberOrg &&
              filters["profile_id"] === "user" &&
              filters["is_active"] === true
              ? { role }
              : null
            : table === "organizations"
              ? { is_fictional: fictional }
              : table === "appointments" &&
                  filters["organization_id"] === appointmentOrg &&
                  filters["id"] === "appt-a"
                ? { status }
                : null;
        return { data, error: null };
      }),
    };
    return chain;
  });
  const rpc = vi.fn(
    async (
      _name: string,
      _args: unknown,
    ): Promise<{ data: string | null; error: { code: string; message: string } | null }> => ({
      data: "appt-a",
      error: null,
    }),
  );
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, rpc, checks };
}
it.each([
  { role: null },
  { role: "doctor" as const },
  { role: "management" as const },
  { fictional: false },
  { memberOrg: "hospital-b" },
])("rejects unauthorized booking and update: %j", async (options) => {
  const { db, rpc } = database(options);
  expect((await savePortalBooking(db, "user", booking)).ok).toBe(false);
  expect((await savePortalAppointmentChange(db, "user", change)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it.each(["patient", "operations_staff", "administrator"] as const)(
  "calls the database booking RPC as the signed-in %s",
  async (role) => {
    const { db, rpc } = database({ role });
    expect(await savePortalBooking(db, "user", booking)).toEqual({
      ok: true,
      appointmentId: "appt-a",
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("book_appointment", {
      p_organization_id: booking.organizationId,
      p_patient_id: booking.patientId,
      p_practitioner_id: booking.practitionerId,
      p_start_time: booking.startsAt,
      p_appointment_type: booking.type,
    });
  },
);
it("reports a database booking conflict and does not claim success", async () => {
  const { db, rpc } = database();
  rpc.mockResolvedValueOnce({
    data: null,
    error: { code: "23P01", message: "That time is no longer available" },
  });
  expect(await savePortalBooking(db, "user", booking)).toEqual({
    ok: false,
    error: "That time is no longer available",
  });
});
it("denies cross-organisation status changes before the RPC", async () => {
  const { db, rpc } = database({ appointmentOrg: "hospital-b" });
  expect((await savePortalAppointmentChange(db, "user", change)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("fails closed for a stale appointment state", async () => {
  const { db, rpc } = database({ status: "completed" });
  expect((await savePortalAppointmentChange(db, "user", change)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("calls the audited transition RPC for confirmation and cancellation", async () => {
  const { db, rpc } = database({ role: "patient" });
  expect(await savePortalAppointmentChange(db, "user", change)).toEqual({ ok: true });
  expect(await savePortalAppointmentChange(db, "user", { ...change, status: "cancelled" })).toEqual(
    { ok: true },
  );
  expect(rpc.mock.calls).toEqual([
    ["transition_appointment", { p_appointment_id: "appt-a", p_status: "confirmed" }],
    ["transition_appointment", { p_appointment_id: "appt-a", p_status: "cancelled" }],
  ]);
});
