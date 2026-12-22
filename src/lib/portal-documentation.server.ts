import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "./portal-access.server";
import { readPortalRecords } from "./portal-records.server";
import {
  clinicalDraftSchema,
  clinicalNoteKeySchema,
  clinicalNoteWriteSchema,
  clinicalNotePublishSchema,
  type ClinicalNote,
  type PublishedVisitSummary,
} from "./portal-documentation";
import type { ActionResult } from "./portal-types";

type Db = SupabaseClient<Database>;
const denied = {
  ok: false,
  error: "This account cannot access the requested clinical documentation.",
} as const;
const invalid = { ok: false, error: "Invalid clinical documentation request." } as const;

// Never expose raw database errors: a validation or constraint error may include
// clinical text. The RPCs recheck role, organisation and appointment ownership
// and serialize writes using the caller's authenticated database client.
function failed(code?: string) {
  return {
    ok: false as const,
    error:
      code === "PT409"
        ? "The saved note has changed. Reload it before editing again."
        : code === "55006"
          ? "This note is already published and cannot be changed."
          : code === "55000"
            ? "The consultation status no longer permits this action. Refresh records."
            : code === "22023"
              ? "Check the note and summary text before trying again."
              : "The clinical documentation action was not confirmed.",
  };
}

const timestamp = z.iso.datetime({ offset: true });
const noteRow = z
  .object({
    appointment_id: z.uuid(),
    clinician_note: z.string(),
    patient_summary: z.string(),
    follow_up: z.string(),
    updated_at: timestamp,
    published_at: timestamp.nullable(),
  })
  .refine(
    (r) =>
      clinicalDraftSchema.safeParse({
        clinicianNote: r.clinician_note,
        patientSummary: r.patient_summary,
        followUp: r.follow_up,
      }).success,
  );
const summaryRows = z.array(
  z.object({
    appointment_id: z.uuid(),
    patient_id: z.uuid(),
    summary: z.string().trim().min(1).max(3000),
    follow_up: z.string().max(2000),
    published_at: timestamp,
  }),
);

function mappedNote(row: unknown, appointmentId: string): ClinicalNote | null {
  const result = noteRow.safeParse(row);
  if (!result.success || result.data.appointment_id !== appointmentId) return null;
  const r = result.data;
  if (r.published_at && !r.patient_summary.trim()) return null;
  return {
    appointmentId: r.appointment_id,
    clinicianNote: r.clinician_note,
    patientSummary: r.patient_summary,
    followUp: r.follow_up,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
  };
}

export async function loadClinicalNote(
  db: Db,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ note: ClinicalNote | null }>> {
  const parsed = clinicalNoteKeySchema.safeParse(input);
  if (!parsed.success) return invalid;
  const { organizationId, appointmentId } = parsed.data;
  if ((await authorizedPortalRole(db, userId, organizationId)) !== "doctor") return denied;
  const { data, error } = await db
    .rpc("get_clinical_note", {
      p_organization_id: organizationId,
      p_appointment_id: appointmentId,
    })
    .maybeSingle();
  if (error) return failed(error.code);
  if (data === null) return { ok: true, note: null };
  const note = mappedNote(data, appointmentId);
  return note ? { ok: true, note } : failed();
}

export async function saveClinicalNoteDraft(
  db: Db,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ note: ClinicalNote }>> {
  const parsed = clinicalNoteWriteSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const { organizationId, appointmentId, expectedUpdatedAt, draft } = parsed.data;
  if ((await authorizedPortalRole(db, userId, organizationId)) !== "doctor") return denied;
  const { data, error } = await db
    .rpc("save_clinical_note_draft", {
      p_organization_id: organizationId,
      p_appointment_id: appointmentId,
      p_clinician_note: draft.clinicianNote,
      p_patient_summary: draft.patientSummary,
      p_follow_up: draft.followUp,
      // Supabase's generated function argument type omits SQL nullability.
      // The migration explicitly requires JSON null for a first insert.
      p_expected_updated_at: expectedUpdatedAt as string,
    })
    .single();
  if (error) return failed(error.code);
  const note = mappedNote(data, appointmentId);
  if (!note || note.publishedAt) return failed();
  return { ok: true, note };
}

export async function publishClinicalNote(
  db: Db,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ note: ClinicalNote }>> {
  const parsed = clinicalNotePublishSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const { organizationId, appointmentId, expectedUpdatedAt } = parsed.data;
  if ((await authorizedPortalRole(db, userId, organizationId)) !== "doctor") return denied;
  const { data, error } = await db
    .rpc("publish_clinical_note", {
      p_organization_id: organizationId,
      p_appointment_id: appointmentId,
      p_expected_updated_at: expectedUpdatedAt,
    })
    .single();
  if (error) return failed(error.code);
  const note = mappedNote(data, appointmentId);
  return note?.publishedAt ? { ok: true, note } : failed();
}

export async function loadPublishedVisitSummaries(
  db: Db,
  userId: string,
  organizationId: string,
): Promise<ActionResult<{ summaries: PublishedVisitSummary[] }>> {
  if (!z.uuid().safeParse(organizationId).success) return invalid;
  if ((await authorizedPortalRole(db, userId, organizationId)) !== "patient") return denied;
  let ownIds: Set<string>;
  try {
    const linked = await readPortalRecords((from, to) =>
      db
        .from("patients")
        .select("id, profile_id", { count: "exact" })
        .eq("organization_id", organizationId)
        .eq("profile_id", userId)
        .order("id")
        .range(from, to),
    );
    if (linked.rows.length !== linked.total || linked.rows.some((r) => r.profile_id !== userId))
      return failed();
    ownIds = new Set(linked.rows.map((r) => r.id));
  } catch {
    return failed();
  }
  if (!ownIds.size) return { ok: true, summaries: [] };
  const { data, error } = await db.rpc("list_published_visit_summaries", {
    p_organization_id: organizationId,
  });
  if (error) return failed(error.code);
  const parsed = summaryRows.safeParse(data);
  if (!parsed.success || parsed.data.some((r) => !ownIds.has(r.patient_id))) return failed();
  // Explicit allow-list; even an unexpected extra field from a backend response
  // cannot be forwarded to the patient.
  return {
    ok: true,
    summaries: parsed.data.map((r) => ({
      appointmentId: r.appointment_id,
      patientId: r.patient_id,
      summary: r.summary,
      followUp: r.follow_up,
      publishedAt: r.published_at,
    })),
  };
}
