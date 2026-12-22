import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { PortalData, PortalWorkspace } from "@/lib/portal-types";
import type { PublishedVisitSummary } from "@/lib/portal-documentation";
import { authorizedPortalRole } from "@/lib/portal-access.server";
import { buildPatientReminders } from "@/lib/portal-notifications";
import { loadPatientReminders } from "@/lib/portal-notifications.server";
import { activePortalSection, signedInWorkspace } from "@/lib/portal-navigation";

vi.mock("@/lib/portal-access.server", () => ({ authorizedPortalRole: vi.fn() }));
const org = "10000000-0000-4000-8000-000000000001";
const user = "10000000-0000-4000-8000-000000000002";
const own = "own";
const other = "other";
const db = {} as SupabaseClient<Database>;
const now = new Date("2026-12-22T20:00:00Z"); // 23 Dec in Kolkata
const appt = (id: string, day: number, status: string, patientId = own, type = "Consultation") => ({
  id,
  patientId,
  startsAt: `2026-12-${day}T04:30:00Z`,
  status,
  type,
  patientName: patientId === own ? "Own patient" : "OTHER SECRET",
  practitionerName: patientId === own ? "Dr. Demo" : "OTHER DOCTOR",
  location: "Room 2",
  queueToken: status === "waiting" ? "Q-002" : null,
});
const w = {
  role: "patient",
  organization: { id: org, isFictional: true },
  clinic: { timezone: "Asia/Kolkata" },
  patients: [
    { id: own, name: "Own patient", registration: "pending", phone: "PRIVATE PHONE" },
    { id: other, name: "OTHER SECRET", registration: "pending" },
  ],
  appointments: [
    appt("today", 23, "scheduled"),
    appt("tomorrow", 24, "confirmed", own, "Follow-up consultation"),
    appt("edge", 30, "scheduled"),
    appt("beyond", 31, "scheduled"),
    appt("past", 22, "scheduled"),
    appt("cancel", 24, "cancelled"),
    appt("completed", 22, "completed"),
    appt("no-show", 23, "no_show"),
    appt("waiting", 22, "waiting"),
    appt("other", 23, "confirmed", other),
  ],
} as PortalWorkspace;
const summary = (
  appointmentId: string,
  patientId: string,
  publishedAt: string,
): PublishedVisitSummary => ({
  appointmentId,
  patientId,
  publishedAt,
  summary: "PRIVATE SUMMARY CONTENT",
  followUp: "PRIVATE FOLLOW UP",
});
const summaries = [
  summary("completed", own, "2026-12-22T04:30:00Z"),
  summary("old", own, "2026-11-20T04:30:00Z"),
  summary("future", own, "2026-12-24T04:30:00Z"),
  summary("other", other, "2026-12-22T04:30:00Z"),
];
const ids = new Set([own]);
const feed = () => buildPatientReminders(w, ids, summaries, now);
const readWorkspace = vi.fn(async () => ({ workspace: w }) as PortalData);
const readLinked = vi.fn(async () => ({ rows: [{ id: own }], total: 1 }));
const readSummaries = vi.fn(async () => ({ ok: true as const, summaries }));
const deps = { readWorkspace, readLinked, readSummaries, now: () => now };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authorizedPortalRole).mockResolvedValue("patient");
  readWorkspace.mockResolvedValue({ workspace: w } as PortalData);
  readLinked.mockResolvedValue({ rows: [{ id: own }], total: 1 });
  readSummaries.mockResolvedValue({ ok: true, summaries });
});

describe("patient reminder projection", () => {
  it("uses clinic dates, includes 7 calendar days and excludes past and beyond-window appointments", () => {
    const r = feed();
    expect(
      r.items.filter((i) => i.key.startsWith("upcoming:")).map((i) => [i.key, i.title, i.section]),
    ).toEqual([
      ["upcoming:today", "Today: appointment", "appointments"],
      ["upcoming:tomorrow", "Tomorrow: follow-up", "follow-ups"],
      ["upcoming:edge", "Upcoming appointment", "appointments"],
    ]);
    expect(r.items.find((i) => i.key === "upcoming:today")?.date).toMatch(/10:00\s*am/i);
  });
  it("prioritizes recorded active visits and labels cancellations separately", () => {
    const r = feed();
    expect(r.items[0]).toMatchObject({
      key: "active:waiting",
      section: "visit-status",
      status: "Waiting",
    });
    expect(r.items[0]?.detail).toContain("Q-002");
    expect(r.items.find((i) => i.key === "cancelled:cancel")?.detail).toContain(
      "not the time it was cancelled",
    );
    expect(r.items.map((i) => i.key)).not.toContain("upcoming:no-show");
    expect(r.items.map((i) => i.key)).not.toContain("upcoming:completed");
  });
  it("includes pending registration and only recent own summary metadata", () => {
    const r = feed();
    expect(r.items.find((i) => i.key === "registration:own")?.status).toBe("Pending");
    expect(r.items.filter((i) => i.key.startsWith("summary:"))).toEqual([
      expect.objectContaining({
        key: "summary:completed",
        section: "visit-history",
        detail: "Your doctor released a summary and follow-up instructions.",
      }),
    ]);
    const json = JSON.stringify(r);
    for (const secret of ["OTHER", "PRIVATE PHONE", "PRIVATE SUMMARY CONTENT", "PRIVATE FOLLOW UP"])
      expect(json).not.toContain(secret);
  });
  it("displays no reminder for complete registration, handles invalid dates and missing summary service", () => {
    const r = buildPatientReminders(
      {
        ...w,
        patients: w.patients.map((p) => ({ ...p, registration: "complete" })),
        appointments: [{ ...appt("invalid", 23, "scheduled"), startsAt: "invalid" }],
      },
      ids,
      null,
      now,
    );
    expect(r).toEqual({ items: [], total: 0, partial: false, summariesUnavailable: true });
  });
  it("caps the display and marks incomplete snapshots", () => {
    const r = buildPatientReminders(
      { ...w, appointments: Array.from({ length: 45 }, (_, i) => appt("a" + i, 23, "confirmed")) },
      ids,
      [],
      now,
    );
    expect(r.items).toHaveLength(40);
    expect(r.total).toBe(46);
    expect(r.partial).toBe(true);
    expect(buildPatientReminders({ ...w, appointmentsTotal: 100 }, ids, [], now).partial).toBe(
      true,
    );
  });
  it("returns nothing for unlinked patients or non-patient/non-fictional workspaces", () => {
    expect(buildPatientReminders(w, new Set(), summaries, now).items).toEqual([]);
    expect(buildPatientReminders({ ...w, role: "doctor" }, ids, summaries, now).items).toEqual([]);
    expect(
      buildPatientReminders(
        { ...w, organization: { ...w.organization, isFictional: false } },
        ids,
        summaries,
        now,
      ).items,
    ).toEqual([]);
  });
});

describe("patient reminder service", () => {
  it("returns only the independently linked patient's records", async () => {
    const result = await loadPatientReminders(db, user, { organizationId: org }, deps);
    expect(result).toEqual({ ok: true, feed: feed() });
    expect(readLinked).toHaveBeenCalledWith(db, user, org);
    expect(readSummaries).toHaveBeenCalledWith(db, user, org);
  });
  it.each(["doctor", "administrator", "management", "operations_staff", null] as const)(
    "denies %s before reading any records",
    async (role) => {
      vi.mocked(authorizedPortalRole).mockResolvedValue(role);
      expect((await loadPatientReminders(db, user, { organizationId: org }, deps)).ok).toBe(false);
      expect(readWorkspace).not.toHaveBeenCalled();
      expect(readLinked).not.toHaveBeenCalled();
    },
  );
  it("rejects extra patient ID input and wrong organisation or non-fictional workspace", async () => {
    expect(
      (await loadPatientReminders(db, user, { organizationId: org, patientId: other }, deps)).ok,
    ).toBe(false);
    expect(authorizedPortalRole).not.toHaveBeenCalled();
    readWorkspace.mockResolvedValueOnce({
      workspace: { ...w, organization: { ...w.organization, id: "another" } },
    } as PortalData);
    expect((await loadPatientReminders(db, user, { organizationId: org }, deps)).ok).toBe(false);
    readWorkspace.mockResolvedValueOnce({
      workspace: { ...w, organization: { ...w.organization, isFictional: false } },
    } as PortalData);
    expect((await loadPatientReminders(db, user, { organizationId: org }, deps)).ok).toBe(false);
    expect(readLinked).not.toHaveBeenCalled();
  });
  it("fails closed for incomplete ownership query or missing linked records", async () => {
    readLinked.mockResolvedValueOnce({ rows: [{ id: own }], total: 2 });
    expect((await loadPatientReminders(db, user, { organizationId: org }, deps)).ok).toBe(false);
    readLinked.mockResolvedValueOnce({ rows: [{ id: "missing" }], total: 1 });
    expect((await loadPatientReminders(db, user, { organizationId: org }, deps)).ok).toBe(false);
    expect(readSummaries).not.toHaveBeenCalled();
  });
  it("keeps other reminders on summary failure and skips fetching summaries for an unlinked account", async () => {
    readSummaries.mockRejectedValueOnce(new Error("unavailable"));
    const r = await loadPatientReminders(db, user, { organizationId: org }, deps);
    expect(r).toMatchObject({ ok: true, feed: { summariesUnavailable: true, total: 6 } });
    readSummaries.mockClear();
    readLinked.mockResolvedValueOnce({ rows: [], total: 0 });
    expect(await loadPatientReminders(db, user, { organizationId: org }, deps)).toEqual({
      ok: true,
      feed: { items: [], total: 0, partial: false, summariesUnavailable: false },
    });
    expect(readSummaries).not.toHaveBeenCalled();
  });
  it("scopes the real linked-record query by both organisation and authenticated profile", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: [{ id: own }], count: 1, error: null }),
    };
    const scopedDb = {
      from: vi.fn().mockReturnValue(query),
    } as unknown as SupabaseClient<Database>;
    const result = await loadPatientReminders(
      scopedDb,
      user,
      { organizationId: org },
      { readWorkspace, readSummaries, now: () => now },
    );
    expect(result.ok).toBe(true);
    expect(scopedDb.from).toHaveBeenCalledWith("patients");
    expect(query.eq.mock.calls).toEqual([
      ["organization_id", org],
      ["profile_id", user],
    ]);
  });
  it("exposes notifications only in the private patient navigation", () => {
    expect(activePortalSection(signedInWorkspace("patient", "", ""), "notifications")).toBe(
      "notifications",
    );
    for (const role of ["doctor", "administrator", "management", "operations_staff"] as const)
      expect(activePortalSection(signedInWorkspace(role, "", ""), "notifications")).toBe("");
  });
});
