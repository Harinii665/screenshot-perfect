import { ownsPortalConsultation } from "./portal-consultation";
import type { PortalWorkspace } from "./portal-types";

export const FOLLOW_UP_TYPE = "Follow-up consultation";

// The existing appointment type is free text. Recognize only explicit follow-up
// labels, not inferred medical needs or ordinary consultation history.
export function followUpAppointments(w: PortalWorkspace) {
  if (!w.organization.isFictional || !["patient", "doctor", "operations_staff"].includes(w.role))
    return [];

  const ids = new Set(w.patients.map((p) => p.id));

  return w.appointments.filter((a) => {
    if (!/\bfollow[\s-]+up\b/iu.test(a.type)) return false;
    if (w.role === "doctor")
      return ownsPortalConsultation(w, a) && !!a.patientId && ids.has(a.patientId);
    if (w.role === "patient") return !!a.patientId && ids.has(a.patientId);
    return true;
  });
}
