import { clinicDate } from "./portal-appointments";
import type { AppRole, PortalWorkspace } from "./portal-types";

export type PortalVisit = PortalWorkspace["appointments"][number];
export type PortalPatient = PortalWorkspace["patients"][number];
export type VisitAction = { organizationId: string; appointmentId: string };

export function canManageVisits(role: AppRole) {
  return role === "operations_staff" || role === "administrator";
}

export function findVisitPatient(w: PortalWorkspace, visit: PortalVisit) {
  // Always join by the database identifier, never a name or a similar record number.
  return w.patients.find((p) => p.id === visit.patientId);
}

export function isVisitToday(visit: PortalVisit, timezone: string, now = new Date()) {
  const today = clinicDate(now, timezone);
  return !!today && clinicDate(new Date(visit.startsAt), timezone) === today;
}

export function checkInBlockReason(
  w: PortalWorkspace,
  visit: PortalVisit,
  now = new Date(),
): string | null {
  if (!w.organization.isFictional || !canManageVisits(w.role))
    return "Your account cannot check patients in.";
  if (!w.clinic || !isVisitToday(visit, w.clinic.timezone, now))
    return "Check-in is available only on the appointment date.";
  if (!["scheduled", "confirmed"].includes(visit.status))
    return "This appointment is no longer awaiting arrival.";
  const patient = findVisitPatient(w, visit);
  if (!patient) return "Patient record not loaded. Refresh records.";
  if (patient.registration !== "Complete") return "Registration must be verified first.";
  return null;
}

export function canMarkWaiting(w: PortalWorkspace, visit: PortalVisit, now = new Date()) {
  return (
    w.organization.isFictional &&
    canManageVisits(w.role) &&
    !!w.clinic &&
    isVisitToday(visit, w.clinic.timezone, now) &&
    visit.status === "checked_in" &&
    !!visit.queueToken &&
    (visit.queueDate == null || findVisitPatient(w, visit)?.registration === "Complete")
  );
}

export function queueRank(visit: PortalVisit) {
  const token = /^Q-(\d+)$/.exec(visit.queueToken ?? "");
  return token ? Number(token[1]) : Number.MAX_SAFE_INTEGER;
}
