import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "@/lib/portal-access.server";
import {
  loadClinicalNote,
  saveClinicalNoteDraft,
  publishClinicalNote,
  loadPublishedVisitSummaries,
} from "@/lib/portal-documentation.server";

vi.mock("@/lib/portal-access.server", () => ({ authorizedPortalRole: vi.fn() }));
const organizationId = "00000000-0000-4000-8000-000000000001";
const appointmentId = "00000000-0000-4000-8000-000000000002";
const patientId = "00000000-0000-4000-8000-000000000003";
const user = "00000000-0000-4000-8000-000000000004";
const key = { organizationId, appointmentId };
const updatedAt = "2026-12-22T04:00:00.001+00:00";
const publishedAt = "2026-12-22T04:00:00.002+00:00";
const draft = {
  clinicianNote: "Private fictional note",
  patientSummary: "Fictional review",
  followUp: "Fictional follow-up",
};
const row = {
  appointment_id: appointmentId,
  clinician_note: draft.clinicianNote,
  patient_summary: draft.patientSummary,
  follow_up: draft.followUp,
  updated_at: updatedAt,
  published_at: null,
};
const summary = {
  appointment_id: appointmentId,
  patient_id: patientId,
  summary: draft.patientSummary,
  follow_up: draft.followUp,
  published_at: publishedAt,
};
function mockDb(data: unknown, error: { code: string; message: string } | null = null) {
  const result = { data, error };
  const single = vi.fn(async () => result);
  const maybeSingle = vi.fn(async () => result);
  const rpc = vi.fn(() => Object.assign(Promise.resolve(result), { single, maybeSingle }));
  const filters = vi.fn((_key: string, _value: string) => linkedQuery);
  const linkedQuery = {
    select: vi.fn(() => linkedQuery),
    eq: filters,
    order: vi.fn(() => linkedQuery),
    range: vi.fn(async () => ({
      data: [{ id: patientId, profile_id: user }],
      count: 1,
      error: null,
    })),
  };
  const from = vi.fn(() => linkedQuery);
  return {
    db: { rpc, from } as unknown as SupabaseClient<Database>,
    rpc,
    single,
    maybeSingle,
    from,
    filters,
    linkedQuery,
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authorizedPortalRole).mockResolvedValue("doctor");
});
it("loads an absent draft without inventing a note or reading a table", async () => {
  const { db, rpc, maybeSingle, from } = mockDb(null);
  expect(await loadClinicalNote(db, user, key)).toEqual({ ok: true, note: null });
  expect(authorizedPortalRole).toHaveBeenCalledWith(db, user, organizationId);
  expect(rpc).toHaveBeenCalledWith("get_clinical_note", {
    p_organization_id: organizationId,
    p_appointment_id: appointmentId,
  });
  expect(maybeSingle).toHaveBeenCalledOnce();
  expect(from).not.toHaveBeenCalled();
});
it("maps the actual nullable published_at and preserves the revision exactly", async () => {
  const { db } = mockDb(row);
  expect(await loadClinicalNote(db, user, key)).toEqual({
    ok: true,
    note: { ...draft, appointmentId, updatedAt, publishedAt: null },
  });
});
it("sends SQL null for a new note and only the allowed draft fields", async () => {
  const { db, rpc, single } = mockDb(row);
  const result = await saveClinicalNoteDraft(db, user, {
    ...key,
    draft: { ...draft, clinicianNote: "  " + draft.clinicianNote + "  " },
    expectedUpdatedAt: null,
  });
  expect(result.ok).toBe(true);
  expect(single).toHaveBeenCalledOnce();
  expect(rpc).toHaveBeenCalledWith("save_clinical_note_draft", {
    p_organization_id: organizationId,
    p_appointment_id: appointmentId,
    p_clinician_note: draft.clinicianNote,
    p_patient_summary: draft.patientSummary,
    p_follow_up: draft.followUp,
    p_expected_updated_at: null,
  });
});
it("passes the exact expected revision to update and publication", async () => {
  const { db, rpc } = mockDb(row);
  expect(
    (await saveClinicalNoteDraft(db, user, { ...key, draft, expectedUpdatedAt: updatedAt })).ok,
  ).toBe(true);
  expect(rpc).toHaveBeenCalledWith(
    "save_clinical_note_draft",
    expect.objectContaining({ p_expected_updated_at: updatedAt }),
  );
  const published = mockDb({ ...row, updated_at: publishedAt, published_at: publishedAt });
  expect(
    await publishClinicalNote(published.db, user, { ...key, expectedUpdatedAt: updatedAt }),
  ).toEqual({
    ok: true,
    note: { ...draft, appointmentId, updatedAt: publishedAt, publishedAt },
  });
  expect(published.rpc).toHaveBeenCalledWith("publish_clinical_note", {
    p_organization_id: organizationId,
    p_appointment_id: appointmentId,
    p_expected_updated_at: updatedAt,
  });
});
it.each(["patient", "operations_staff", "administrator", "management", null] as const)(
  "denies note load, save and publish before RPC for %s",
  async (role) => {
    vi.mocked(authorizedPortalRole).mockResolvedValue(role);
    const { db, rpc } = mockDb(row);
    expect((await loadClinicalNote(db, user, key)).ok).toBe(false);
    expect(
      (await saveClinicalNoteDraft(db, user, { ...key, draft, expectedUpdatedAt: null })).ok,
    ).toBe(false);
    expect((await publishClinicalNote(db, user, { ...key, expectedUpdatedAt: updatedAt })).ok).toBe(
      false,
    );
    expect(rpc).not.toHaveBeenCalled();
  },
);
it("rejects forged identity fields, invalid revisions and empty clinical notes", async () => {
  const { db, rpc } = mockDb(row);
  expect((await loadClinicalNote(db, user, { ...key, patientId })).ok).toBe(false);
  expect(
    (
      await saveClinicalNoteDraft(db, user, {
        ...key,
        draft: { ...draft, clinicianNote: " " },
        expectedUpdatedAt: null,
      })
    ).ok,
  ).toBe(false);
  expect((await publishClinicalNote(db, user, { ...key, expectedUpdatedAt: null })).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("refuses mismatched appointment results and missing publication timestamp", async () => {
  const wrong = mockDb({ ...row, appointment_id: patientId });
  expect((await loadClinicalNote(wrong.db, user, key)).ok).toBe(false);
  expect(
    (await publishClinicalNote(mockDb(row).db, user, { ...key, expectedUpdatedAt: updatedAt })).ok,
  ).toBe(false);
});
it("does not leak raw clinical text in errors and does not report a stale save as successful", async () => {
  const { db } = mockDb(null, { code: "PT409", message: draft.clinicianNote });
  expect(
    await saveClinicalNoteDraft(db, user, { ...key, draft, expectedUpdatedAt: updatedAt }),
  ).toEqual({
    ok: false,
    error: "The saved note has changed. Reload it before editing again.",
  });
});
it("lists only the patient RPC projection even if the result contains extra private fields", async () => {
  vi.mocked(authorizedPortalRole).mockResolvedValue("patient");
  const { db, rpc, from, filters } = mockDb([
    { ...summary, clinician_note: draft.clinicianNote, internal: "private" },
  ]);
  const result = await loadPublishedVisitSummaries(db, user, organizationId);
  expect(result).toEqual({
    ok: true,
    summaries: [
      {
        appointmentId,
        patientId,
        summary: draft.patientSummary,
        followUp: draft.followUp,
        publishedAt,
      },
    ],
  });
  expect(rpc).toHaveBeenCalledWith("list_published_visit_summaries", {
    p_organization_id: organizationId,
  });
  expect(from).toHaveBeenCalledWith("patients");
  expect(filters.mock.calls).toEqual([
    ["organization_id", organizationId],
    ["profile_id", user],
  ]);
});
it("does not load patient summaries for staff and does not accept an unpublished result", async () => {
  const { db, rpc } = mockDb([summary]);
  expect((await loadPublishedVisitSummaries(db, user, organizationId)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
  vi.mocked(authorizedPortalRole).mockResolvedValue("patient");
  expect(
    (
      await loadPublishedVisitSummaries(
        mockDb([{ ...summary, published_at: null }]).db,
        user,
        organizationId,
      )
    ).ok,
  ).toBe(false);
});

it("rejects summary rows belonging to another patient and incomplete ownership reads", async () => {
  vi.mocked(authorizedPortalRole).mockResolvedValue("patient");
  const otherPatient = mockDb([{ ...summary, patient_id: "00000000-0000-4000-8000-000000000099" }]);
  expect((await loadPublishedVisitSummaries(otherPatient.db, user, organizationId)).ok).toBe(false);
  const wrongProfile = mockDb([summary]);
  wrongProfile.linkedQuery.range.mockResolvedValueOnce({
    data: [{ id: patientId, profile_id: "other" }],
    count: 1,
    error: null,
  });
  expect((await loadPublishedVisitSummaries(wrongProfile.db, user, organizationId)).ok).toBe(false);
  expect(wrongProfile.rpc).not.toHaveBeenCalled();
});
it("does not read summaries for an account with no linked patient", async () => {
  vi.mocked(authorizedPortalRole).mockResolvedValue("patient");
  const { db, rpc, linkedQuery } = mockDb([summary]);
  linkedQuery.range.mockResolvedValueOnce({ data: [], count: 0, error: null });
  expect(await loadPublishedVisitSummaries(db, user, organizationId)).toEqual({
    ok: true,
    summaries: [],
  });
  expect(rpc).not.toHaveBeenCalled();
});
