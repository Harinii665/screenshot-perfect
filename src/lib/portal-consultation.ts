import { clinicDate } from "./portal-appointments";
import type { PortalWorkspace } from "./portal-types";
import { findVisitPatient, type PortalVisit, type VisitAction } from "./portal-visit";

export type ConsultationChange = "in_consultation" | "completed";
export type ConsultationRequest = VisitAction & { status: ConsultationChange };

export function ownsPortalConsultation(w: PortalWorkspace, visit: PortalVisit) {
  return (
    w.organization.isFictional &&
    w.role === "doctor" &&
    !!visit.practitionerId &&
    !!w.ownPractitionerIds?.includes(visit.practitionerId)
  );
}

/** New starts require today's arrival. An already-started visit may be completed after
 * midnight; an older active record remains explicit in the confirmation dialog. */
export function consultationBlockReason(
  w: PortalWorkspace,
  visit: PortalVisit,
  status: ConsultationChange,
  now = new Date(),
): string | null {
  if (!ownsPortalConsultation(w, visit))
    return "This visit is not assigned to your clinical account.";
  if (!w.clinic) return "Clinic settings are unavailable. Refresh records.";
  const today = clinicDate(now, w.clinic.timezone);
  const date = clinicDate(new Date(visit.startsAt), w.clinic.timezone);
  if (!today || !date) return "The appointment date is unavailable.";
  if (status === "completed") {
    if (date > today || visit.status !== "in_consultation")
      return "Only a visit already in consultation can be completed.";
    return null;
  }
  if (date !== today) return "Consultations can start only on the appointment date.";
  if (!["checked_in", "waiting"].includes(visit.status) || !visit.queueToken)
    return "The receptionist must check the patient in and issue a queue token first.";
  if (findVisitPatient(w, visit)?.registration !== "Complete")
    return "Verified registration is required before starting the consultation.";
  return null;
}
