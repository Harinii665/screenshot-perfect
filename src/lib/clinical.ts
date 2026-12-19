import {
  type Appointment,
  patients,
  PERSONA_PRACTITIONER_ID,
  initialAppointments,
  diagnostics,
  documents,
  referrals,
  followUps,
} from "@/data/mock";

export type RecordFact = { id: string; category: string; text: string };
export const clinicalPatients = patients.filter(
  (p) =>
    p.primaryPractitionerId === PERSONA_PRACTITIONER_ID ||
    initialAppointments.some(
      (a) => a.practitionerId === PERSONA_PRACTITIONER_ID && a.patientId === p.id,
    ),
);

export function recordFacts(patientId: string): RecordFact[] {
  const p = clinicalPatients.find((p) => p.id === patientId);
  if (!p) return [];
  return [
    {
      id: "allergies",
      category: "Recorded allergies",
      text: p.allergies.join(", ") || "No allergies recorded in the demo record",
    },
    ...p.recorded.map((text, i) => ({ id: "history-" + i, category: "Recorded history", text })),
    ...initialAppointments
      .filter((a) => a.patientId === p.id && a.status === "Completed")
      .map((a) => ({
        id: a.id,
        category: "Previous visit",
        text: a.date + " · " + a.type,
      })),
    ...diagnostics
      .filter((d) => d.patientId === p.id)
      .map((d) => ({
        id: d.id,
        category: "Diagnostic coordination",
        text: d.test + " · " + d.status + " · Ordered " + d.ordered,
      })),
    ...referrals
      .filter((r) => r.patientId === p.id)
      .map((r) => ({
        id: r.id,
        category: "Referral",
        text: r.to + " · " + r.status,
      })),
    ...followUps
      .filter((f) => f.patientId === p.id)
      .map((f) => ({
        id: f.id,
        category: "Follow-up",
        text: f.title + " · " + f.status + " · " + f.due,
      })),
    ...documents
      .filter((d) => d.patientId === p.id)
      .map((d) => ({
        id: d.id,
        category: "Indexed document",
        text: d.title + " · " + d.date,
      })),
  ];
}

export function validateHighlights(facts: RecordFact[], value: unknown): RecordFact[] | null {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 5 ||
    new Set(value).size !== value.length ||
    !value.every((id) => typeof id === "string")
  )
    return null;
  const selected = value.map((id) => facts.find((f) => f.id === id));
  if (selected.some((f) => !f)) return null;
  // Allergy information always remains visible, independent of the model.
  const allergy = facts.find((f) => f.id === "allergies");
  return [
    ...(allergy ? [allergy] : []),
    ...(selected.filter((f) => f && f.id !== "allergies") as RecordFact[]),
  ].slice(0, 5);
}

export type VisitNote = {
  appointmentId: string;
  clinicianNote: string;
  patientSummary: string;
  published: boolean;
};

export function canDocument(a: Appointment) {
  return (
    a.practitionerId === PERSONA_PRACTITIONER_ID &&
    (a.status === "In consultation" || a.status === "Completed")
  );
}

export function saveVisitNote(
  appointments: Appointment[],
  notes: Record<string, VisitNote>,
  appointmentId: string,
  clinicianNote: string,
  patientSummary: string,
  publish: boolean,
): Record<string, VisitNote> | null {
  const a = appointments.find((a) => a.id === appointmentId);
  const existing = notes[appointmentId];
  if (
    !a ||
    !canDocument(a) ||
    existing?.published ||
    clinicianNote.length > 2000 ||
    patientSummary.length > 1000 ||
    !clinicianNote.trim() ||
    (publish && (a.status !== "Completed" || !patientSummary.trim()))
  )
    return null;
  return {
    ...notes,
    [appointmentId]: {
      appointmentId,
      clinicianNote: clinicianNote.trim(),
      patientSummary: patientSummary.trim(),
      published: publish,
    },
  };
}
