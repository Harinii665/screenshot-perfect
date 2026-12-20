import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { consultationBlockReason, ownsPortalConsultation } from "@/lib/portal-consultation";
import { savePortalConsultationChange } from "@/lib/portal-consultation.server";
import type { PortalWorkspace } from "@/lib/portal-types";
import type { PortalVisit } from "@/lib/portal-visit";

const org = "hospital-a";
const user = "doctor-user";
const now = new Date("2026-12-20T19:00:00Z"); // 21 Dec in India
const visit: PortalVisit = {
  id: "visit-a",
  startsAt: "2026-12-21T04:00:00Z",
  type: "Consultation",
  status: "waiting",
  location: "Room 1",
  patientName: "Arjun Test",
  patientId: "p1",
  patientRecordNumber: "PT-001",
  practitionerId: "own-doctor",
  practitionerName: "Dr. Example",
  queueToken: "Q-001",
  queueDate: "2026-12-21",
};
function workspace(): PortalWorkspace {
  return {
    organization: { id: org, name: "Hospital A", isFictional: true },
    role: "doctor",
    ownPractitionerIds: ["own-doctor"],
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
        id: "p1",
        name: "Arjun Test",
        recordNumber: "PT-001",
        phone: null,
        email: null,
        registration: "Complete",
        hasAccount: false,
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
it("only presents actions for an active linked doctor in the fictional organisation", () => {
  const w = workspace();
  expect(ownsPortalConsultation(w, visit)).toBe(true);
  expect(ownsPortalConsultation(w, { ...visit, practitionerId: "other" })).toBe(false);
  expect(ownsPortalConsultation({ ...w, role: "operations_staff" }, visit)).toBe(false);
  expect(ownsPortalConsultation({ ...w, ownPractitionerIds: [] }, visit)).toBe(false);
});
it("requires today's queue token and verified registration to start", () => {
  const w = workspace();
  expect(consultationBlockReason(w, visit, "in_consultation", now)).toBeNull();
  expect(
    consultationBlockReason(
      w,
      { ...visit, startsAt: "2026-12-22T04:00:00Z" },
      "in_consultation",
      now,
    ),
  ).toContain("appointment date");
  expect(
    consultationBlockReason(w, { ...visit, queueToken: null }, "in_consultation", now),
  ).toContain("token");
  w.patients[0]!.registration = "Pending";
  expect(consultationBlockReason(w, visit, "in_consultation", now)).toContain("registration");
});
it("can complete a previously started visit, but cannot complete a waiting or future visit", () => {
  const w = workspace();
  expect(
    consultationBlockReason(
      w,
      { ...visit, status: "in_consultation", startsAt: "2026-12-19T04:00:00Z" },
      "completed",
      now,
    ),
  ).toBeNull();
  expect(consultationBlockReason(w, visit, "completed", now)).toContain("already in consultation");
  expect(
    consultationBlockReason(
      w,
      { ...visit, status: "in_consultation", startsAt: "2026-12-22T04:00:00Z" },
      "completed",
      now,
    ),
  ).toContain("already in consultation");
});

type MockOptions = {
  role?: string | null;
  fictional?: boolean;
  visitOrg?: string;
  owned?: boolean;
  status?: string;
  date?: string;
  token?: string | null;
  registration?: string;
  active?: boolean;
};
function database({
  role = "doctor",
  fictional = true,
  visitOrg = org,
  owned = true,
  status = "waiting",
  date = visit.startsAt,
  token = "Q-001",
  registration = "Complete",
  active = true,
}: MockOptions = {}) {
  const rpc = vi.fn(
    async (
      _name: string,
      _args: unknown,
    ): Promise<{ data: string | null; error: { code: string; message: string } | null }> => ({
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
      maybeSingle: vi.fn(async () => {
        const data =
          table === "organization_memberships"
            ? role && filters["organization_id"] === org && filters["profile_id"] === user
              ? { role }
              : null
            : table === "organizations"
              ? { is_fictional: fictional }
              : table === "clinic_settings"
                ? { timezone: "Asia/Kolkata" }
                : table === "appointments" &&
                    filters["organization_id"] === visitOrg &&
                    filters["id"] === visit.id
                  ? {
                      id: visit.id,
                      practitioner_id: visit.practitionerId,
                      patient_id: "p1",
                      status,
                      starts_at: date,
                      queue_token: token,
                    }
                  : table === "practitioners" &&
                      filters["organization_id"] === org &&
                      filters["profile_id"] === user &&
                      owned &&
                      active
                    ? { id: visit.practitionerId }
                    : table === "patients" &&
                        filters["organization_id"] === org &&
                        filters["id"] === "p1"
                      ? { registration_status: registration }
                      : null;
        return { data, error: null };
      }),
    };
    return chain;
  });
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, from, rpc };
}
const start = { organizationId: org, appointmentId: visit.id, status: "in_consultation" as const };
const finish = { ...start, status: "completed" as const };
it.each<MockOptions>([
  { role: "patient" },
  { role: "operations_staff" },
  { role: "administrator" },
  { role: "management" },
  { role: null },
  { fictional: false },
  { visitOrg: "hospital-b" },
  { owned: false },
  { active: false },
])("rejects unauthorised consultation actions %j", async (options) => {
  const { db, rpc } = database(options);
  expect((await savePortalConsultationChange(db, user, start, now)).ok).toBe(false);
  expect((await savePortalConsultationChange(db, user, finish, now)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it.each<MockOptions>([
  { status: "confirmed" },
  { token: null },
  { registration: "Pending" },
  { date: "2026-12-19T04:00:00Z" },
  { date: "2026-12-22T04:00:00Z" },
])("rejects invalid consultation start %j", async (options) => {
  const { db, rpc } = database(options);
  expect((await savePortalConsultationChange(db, user, start, now)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it.each(["checked_in", "waiting"])(
  "starts a verified %s visit through the audited RPC",
  async (status) => {
    const { db, rpc } = database({ status });
    rpc.mockResolvedValueOnce({ data: "in_consultation", error: null });
    expect(await savePortalConsultationChange(db, user, start, now)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("transition_appointment", {
      p_appointment_id: visit.id,
      p_status: "in_consultation",
    });
  },
);
it("completes only a consultation already in progress, including older ongoing visits", async () => {
  const { db, rpc } = database({ status: "in_consultation", date: "2026-12-19T04:00:00Z" });
  rpc.mockResolvedValueOnce({ data: "completed", error: null });
  expect(await savePortalConsultationChange(db, user, finish, now)).toEqual({ ok: true });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("transition_appointment", {
    p_appointment_id: visit.id,
    p_status: "completed",
  });
});
it("fails closed if an appointment is waiting or future-dated when asked to complete", async () => {
  for (const options of [
    { status: "waiting" },
    { status: "in_consultation", date: "2026-12-22T04:00:00Z" },
  ]) {
    const { db, rpc } = database(options);
    expect((await savePortalConsultationChange(db, user, finish, now)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  }
});
it("does not claim success when the transition RPC refuses or returns an unexpected status", async () => {
  const { db, rpc } = database();
  rpc.mockResolvedValueOnce({
    data: null,
    error: { code: "22023", message: "Appointment cannot move" },
  });
  expect(await savePortalConsultationChange(db, user, start, now)).toMatchObject({
    ok: false,
    error: "Appointment cannot move",
  });
  rpc.mockResolvedValueOnce({ data: "waiting", error: null });
  expect((await savePortalConsultationChange(db, user, start, now)).ok).toBe(false);
});
