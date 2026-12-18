import type { Appointment } from "../data/mock";

export type VisitAction = "submit-registration" | "review-registration" | "check-in" | "start-consultation" | "complete";
export type VisitResult = { ok: true; appointments: Appointment[] } | { ok: false; error: string };
export function isBooked(a: Appointment) {
  return a.status === "Scheduled" || a.status === "Confirmed";
}
export function isQueued(a: Appointment) {
  return a.status === "Waiting" || a.status === "Checked in";
}
export function queueFor(appointments: Appointment[], date: string, practitionerId: string) {
  return appointments.filter(a => a.date === date && a.practitionerId === practitionerId && isQueued(a))
    .sort((a, b) => (a.queueOrder ?? appointments.indexOf(a)) - (b.queueOrder ?? appointments.indexOf(b)));
}
export function queuePosition(appointments: Appointment[], appointment: Appointment) {
  const index = queueFor(appointments, appointment.date, appointment.practitionerId).findIndex(a => a.id === appointment.id);
  return index < 0 ? null : index + 1;
}
export function applyVisitAction(appointments: Appointment[], id: string, action: VisitAction, date: string): VisitResult {
  const a = appointments.find(item => item.id === id);
  const fail = (error: string): VisitResult => ({ok:false,error});
  if (!a) return fail("Appointment not found.");
  let next: Appointment;
  if (action === "submit-registration") {
    if (!isBooked(a) || a.preRegistration) return fail("Registration cannot be submitted for this visit.");
    next = {...a, preRegistration:"Submitted"};
  } else if (action === "review-registration") {
    if (!isBooked(a) || a.preRegistration === "Reviewed") return fail("Registration cannot be reviewed for this visit.");
    next = {...a, preRegistration:"Reviewed"};
  } else {
    if (a.date !== date) return fail("Select the appointment's simulated visit date.");
    if (action === "check-in") {
      if (!isBooked(a) || a.preRegistration !== "Reviewed") return fail("Review registration before checking in.");
      const n = Math.max(appointments.length, ...appointments.map(item => item.queueOrder ?? 0)) + 1;
      next = {...a, status:"Waiting", queueOrder:n, queueToken:"Q-" + String(n).padStart(3,"0")};
      delete next.waitMins;
    } else if (action === "start-consultation") {
      if (!isQueued(a) || queuePosition(appointments,a) !== 1) return fail("Call the first waiting patient.");
      if (appointments.some(item => item.date === date && item.practitionerId === a.practitionerId && item.status === "In consultation")) {
        return fail("Complete the current consultation first.");
      }
      next = {...a, status:"In consultation", waitMins:0};
    } else {
      if (a.status !== "In consultation") return fail("Start the consultation before completing it.");
      next = {...a, status:"Completed", waitMins:0};
    }
  }
  return {ok:true, appointments:appointments.map(item => item.id === id ? next : item)};
}
