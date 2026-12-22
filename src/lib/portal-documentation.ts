import { z } from "zod";
import { ownsPortalConsultation } from "./portal-consultation";
import type { ActionResult, PortalWorkspace } from "./portal-types";

export const clinicalDraftSchema = z
  .object({
    clinicianNote: z.string().trim().min(1).max(10000),
    patientSummary: z.string().trim().max(3000),
    followUp: z.string().trim().max(2000),
  })
  .strict();
export const clinicalNoteKeySchema = z
  .object({ organizationId: z.uuid(), appointmentId: z.uuid() })
  .strict();
const revision = z.iso.datetime({ offset: true });
export const clinicalNoteWriteSchema = clinicalNoteKeySchema
  .extend({ draft: clinicalDraftSchema, expectedUpdatedAt: revision.nullable() })
  .strict();
export const clinicalNotePublishSchema = clinicalNoteKeySchema
  .extend({ expectedUpdatedAt: revision })
  .strict();

export type ClinicalDraft = z.infer<typeof clinicalDraftSchema>;
export const emptyClinicalDraft: ClinicalDraft = {
  clinicianNote: "",
  patientSummary: "",
  followUp: "",
};
export type ClinicalNote = ClinicalDraft & {
  appointmentId: string;
  updatedAt: string;
  publishedAt: string | null;
};
export type ClinicalNoteKey = { organizationId: string; appointmentId: string };
export type ClinicalNoteWrite = ClinicalNoteKey & {
  draft: ClinicalDraft;
  expectedUpdatedAt: string | null;
};

// Server adapter; the database independently enforces assignment, roles,
// organisation, visit status, immutable publication and revision checks.
export interface ClinicalDocumentationService {
  load: (key: ClinicalNoteKey) => Promise<ActionResult<{ note: ClinicalNote | null }>>;
  saveDraft: (input: ClinicalNoteWrite) => Promise<ActionResult<{ note: ClinicalNote }>>;
  publish: (
    input: ClinicalNoteKey & { expectedUpdatedAt: string },
  ) => Promise<ActionResult<{ note: ClinicalNote }>>;
}

// Deliberately separate public projection: never deliver clinicianNote to a patient.
export type PublishedVisitSummary = {
  appointmentId: string;
  patientId: string;
  summary: string;
  followUp: string;
  publishedAt: string;
};

export function documentationVisits(w: PortalWorkspace) {
  return w.appointments.filter(
    (a) =>
      ownsPortalConsultation(w, a) &&
      !!a.patientId &&
      w.patients.some((p) => p.id === a.patientId) &&
      ["in_consultation", "completed"].includes(a.status),
  );
}
export function canPublishClinicalNote(
  visit: PortalWorkspace["appointments"][number],
  note: ClinicalNote | null,
) {
  return (
    visit.status === "completed" && !!note && !note.publishedAt && !!note.patientSummary.trim()
  );
}
