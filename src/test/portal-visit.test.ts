import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  checkInPortalVisit,
  placePortalVisitInQueue,
  verifyPortalRegistration,
} from "@/lib/portal-visit.server";
import {
  checkInBlockReason,
  canMarkWaiting,
  isVisitToday,
  type PortalVisit,
} from "@/lib/portal-visit";
import type { AppRole, PortalWorkspace } from "@/lib/portal-types";

const now = new Date("2026-12-20T19:00:00Z"); // 21 Dec, 00:30 IST
const organizationId = "hospital-a";
const visit: PortalVisit = {
  id: "visit-a",
  type: "Consultation",
  status: "confirmed",
  startsAt: "2026-12-21T04:00:00Z",
  location: "Room 1",
  patientName: "Arjun Test",
  practitionerName: "Dr. Example",
  patientId: "patient-a",
  patientRecordNumber: "PT-001",
};
function workspace(role: AppRole = "operations_staff"): PortalWorkspace {
  return {
    organization: { id: organizationId, name: "Hospital A", isFictional: true },
    role,
    clinic: {
      name: "Clinic A",
      timezone: "Asia/Kolkata",
      opensAt: "09:00",
      closesAt: "17:00",
      workingDays: [1, 2, 3, 4, 5],
      languages: ["English"],
    },
    patients: [
      {
        id: "patient-a",
        name: "Arjun Test",
        recordNumber: "PT-001",
        birthDate: "2000-08-12",
        registration: "Complete",
        hasAccount: false,
        phone: null,
        email: null,
      },
    ],
    appointments: [visit],
    practitioners: [],
    calls: [],
    callbacks: [],
    analytics: null,
    members: [],
    invitations: [],
    audit: [],
  };
}
it("uses the clinic date, not UTC or the browser's local date", () => {
  expect(isVisitToday(visit, "Asia/Kolkata", now)).toBe(true);
  expect(isVisitToday(visit, "UTC", now)).toBe(false);
  expect(checkInBlockReason(workspace(), visit, now)).toBeNull();
  expect(
    checkInBlockReason(workspace(), { ...visit, startsAt: "2026-12-22T04:00:00Z" }, now),
  ).toContain("appointment date");
  expect(
    checkInBlockReason(workspace(), { ...visit, startsAt: "2026-12-19T04:00:00Z" }, now),
  ).toContain("appointment date");
});
it("requires the exact loaded patient ID and completed registration", () => {
  const w = workspace();
  expect(checkInBlockReason(w, { ...visit, patientId: "other" }, now)).toContain("not loaded");
  w.patients[0]!.registration = "Pending";
  expect(checkInBlockReason(w, visit, now)).toContain("verified");
  expect(checkInBlockReason(w, { ...visit, status: "cancelled" }, now)).toContain("no longer");
});
it("allows waiting only for same-day checked-in appointments with a token", () => {
  const w = workspace();
  expect(
    canMarkWaiting(
      w,
      { ...visit, status: "checked_in", queueToken: "Q-001", queueDate: "2026-12-21" },
      now,
    ),
  ).toBe(true);
  expect(canMarkWaiting(w, { ...visit, status: "checked_in" }, now)).toBe(false);
  expect(canMarkWaiting(w, { ...visit, status: "waiting", queueToken: "Q-001" }, now)).toBe(false);
  expect(
    canMarkWaiting(
      workspace("patient"),
      { ...visit, status: "checked_in", queueToken: "Q-001" },
      now,
    ),
  ).toBe(false);
});
function dbMock({
  role = "operations_staff",
  fictional = true,
  visitOrg = organizationId,
  status = "checked_in",
  startsAt = visit.startsAt,
  token = "Q-001",
}: {
  role?: string | null;
  fictional?: boolean;
  visitOrg?: string;
  status?: string;
  startsAt?: string;
  token?: string | null;
} = {}) {
  const rpc = vi.fn(
    async (
      _name: string,
      _args: unknown,
    ): Promise<{ data: unknown; error: { code: string; message: string } | null }> => ({
      data: null,
      error: null,
    }),
  );
  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {};
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((key: string, value: unknown) => {
        filters[key] = value;
        return chain;
      }),
      maybeSingle: vi.fn(async () => ({
        data:
          table === "organization_memberships"
            ? role
              ? { role }
              : null
            : table === "organizations"
              ? { is_fictional: fictional }
              : table === "clinic_settings"
                ? { timezone: "Asia/Kolkata" }
                : table === "appointments" &&
                    filters["organization_id"] === visitOrg &&
                    filters["id"] === visit.id
                  ? { status, starts_at: startsAt, queue_token: token }
                  : null,
        error: null,
      })),
    };
    return chain;
  });
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, rpc, from };
}
const request = { organizationId, appointmentId: visit.id };
const registration = { organizationId, patientId: "patient-a" };

it.each([
  { role: "patient" },
  { role: "doctor" },
  { role: "management" },
  { role: null },
  { fictional: false },
])("denies unauthorized visit operations %j", async (options) => {
  const { db, rpc } = dbMock(options);
  expect((await verifyPortalRegistration(db, "user", registration)).ok).toBe(false);
  expect((await checkInPortalVisit(db, "user", request)).ok).toBe(false);
  expect((await placePortalVisitInQueue(db, "user", request, now)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it.each(["operations_staff", "administrator"])(
  "uses the verified registration RPC for %s",
  async (role) => {
    const { db, rpc } = dbMock({ role });
    rpc.mockResolvedValueOnce({ data: "Complete", error: null });
    expect(await verifyPortalRegistration(db, "user", registration)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("verify_patient_registration", {
      p_organization_id: organizationId,
      p_patient_id: "patient-a",
    });
  },
);
it("explains refused verification without creating a duplicate or changing the registration locally", async () => {
  const { db, rpc } = dbMock();
  rpc.mockResolvedValueOnce({
    data: null,
    error: { code: "22023", message: "Registration details are incomplete" },
  });
  expect(await verifyPortalRegistration(db, "user", registration)).toMatchObject({
    ok: false,
    error: expect.stringContaining("requires a phone or email"),
  });
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("returns only the actual database-issued token", async () => {
  const { db, rpc } = dbMock();
  rpc.mockResolvedValueOnce({
    data: [{ appointment_id: visit.id, status: "checked_in", queue_token: "Q-021" }],
    error: null,
  });
  expect(await checkInPortalVisit(db, "user", request)).toEqual({ ok: true, queueToken: "Q-021" });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("check_in_appointment", {
    p_organization_id: organizationId,
    p_appointment_id: visit.id,
  });
});
it("does not report success with a refused or mismatched token", async () => {
  const { db, rpc } = dbMock();
  rpc.mockResolvedValueOnce({
    data: null,
    error: { code: "22023", message: "Check-in is only available on the day of the visit" },
  });
  expect(await checkInPortalVisit(db, "user", request)).toMatchObject({
    ok: false,
    error: expect.stringContaining("day of the visit"),
  });
  rpc.mockResolvedValueOnce({
    data: [{ appointment_id: "another", status: "checked_in", queue_token: "Q-001" }],
    error: null,
  });
  expect((await checkInPortalVisit(db, "user", request)).ok).toBe(false);
});
it.each([
  { visitOrg: "other" },
  { status: "waiting" },
  { token: null },
  { startsAt: "2026-12-22T04:00:00Z" },
])("denies invalid queue transition %j", async (options) => {
  const { db, rpc } = dbMock(options);
  expect((await placePortalVisitInQueue(db, "user", request, now)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("marks a checked-in visit waiting through the audited transition RPC", async () => {
  const { db, rpc } = dbMock();
  rpc.mockResolvedValueOnce({ data: "waiting", error: null });
  expect(await placePortalVisitInQueue(db, "user", request, now)).toEqual({ ok: true });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("transition_appointment", {
    p_appointment_id: visit.id,
    p_status: "waiting",
  });
});
it("explains why an active consultation cannot be moved back to waiting", async () => {
  const { db, rpc } = dbMock({ status: "in_consultation" });
  expect(await placePortalVisitInQueue(db, "user", request, now)).toMatchObject({
    ok: false,
    error: expect.stringMatching(/already started/i),
  });
  expect(rpc).not.toHaveBeenCalled();
});
