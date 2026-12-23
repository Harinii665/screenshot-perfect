import { clinicDate } from "./portal-appointments";
import { isUpcomingAppointment } from "./portal-appointment-search";
import type { PortalWorkspace } from "./portal-types";

type Appointment = PortalWorkspace["appointments"][number];

// Never match by name. Only the already-authorised, loaded records are considered.
export function patientAppointments(appointments: Appointment[], patientId: string) {
  return appointments
    .filter(
      (a) => !!patientId && a.patientId === patientId && Number.isFinite(Date.parse(a.startsAt)),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export function nextPatientAppointment(
  appointments: Appointment[],
  patientId: string,
  now = new Date(),
) {
  return patientAppointments(appointments, patientId).find((a) => isUpcomingAppointment(a, now));
}

export function sameDayPatientAppointments(
  appointments: Appointment[],
  patientId: string,
  day: string,
  timezone: string,
) {
  if (!day) return [];
  return patientAppointments(appointments, patientId).filter(
    (a) =>
      ["scheduled", "confirmed", "checked_in", "waiting", "in_consultation"].includes(a.status) &&
      clinicDate(new Date(a.startsAt), timezone) === day,
  );
}
