import { ownsPortalConsultation } from "./portal-consultation";
import { appointmentStatusLabel } from "./portal-appointment-search";
import type { ActionResult, PortalWorkspace } from "./portal-types";

export type PreVisitFact = { id: string; category: string; text: string };

export function preVisitPatients(w: PortalWorkspace) {
  if (w.role !== "doctor" || !w.organization.isFictional) return [];
  const assigned = new Set(
    w.appointments.filter((a) => ownsPortalConsultation(w, a)).map((a) => a.patientId),
  );
  return w.patients.filter((p) => assigned.has(p.id));
}
export function preVisitFacts(w: PortalWorkspace, patientId: string): PreVisitFact[] {
  const patient = preVisitPatients(w).find((p) => p.id === patientId);
  if (!patient) return [];
  const timezone = w.clinic?.timezone ?? "UTC";
  const visits = w.appointments
    .filter((a) => a.patientId === patient.id && ownsPortalConsultation(w, a))
    .sort(
      (a, b) =>
        (Date.parse(b.startsAt) || 0) - (Date.parse(a.startsAt) || 0) || a.id.localeCompare(b.id),
    );
  const format = (value: string) => {
    try {
      return new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: timezone,
      }).format(new Date(value));
    } catch {
      return "Date unavailable";
    }
  };
  return [
    {
      id: "registration",
      category: "Registration",
      text: "Registration status: " + patient.registration,
    },
    ...visits.slice(0, 20).map((a) => ({
      id: "visit:" + a.id,
      category: a.status === "completed" ? "Completed visit" : "Appointment",
      text: [
        format(a.startsAt),
        a.type,
        appointmentStatusLabel(a.status),
        a.departmentName,
        a.location,
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  ];
}
// AI may rank existing source facts, never invent text. The future authenticated
// adapter must fetch and authorize the facts on the server and return their IDs.
export interface PreVisitHighlightsService {
  select: (input: {
    organizationId: string;
    patientId: string;
  }) => Promise<ActionResult<{ factIds: string[] }>>;
}
export function validatePreVisitHighlights(
  facts: PreVisitFact[],
  response: unknown,
): PreVisitFact[] | null {
  if (
    !Array.isArray(response) ||
    response.length < 1 ||
    response.length > 5 ||
    new Set(response).size !== response.length ||
    !response.every((v) => typeof v === "string")
  )
    return null;
  const selected = response.map((id) => facts.find((f) => f.id === id));
  if (selected.some((f) => !f)) return null;
  return selected as PreVisitFact[];
}
