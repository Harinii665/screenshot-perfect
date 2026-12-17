import { DEMO_TODAY, PERSONA_PATIENT_ID, patients, practitioners, type Appointment } from "../data/mock";
import type { ClinicProfile } from "./receptionist";

export interface BookingRequest {
  patientId: string;
  practitionerId: string;
  date: string;
  time: string;
}
export type BookingResult = { ok: true; appointment: Appointment } | { ok: false; error: string };
export const bookablePractitioners = practitioners.filter(p => p.department !== "Diagnostics & Imaging");
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export function bookingDates(profile: ClinicProfile): string[] {
  const start = new Date(DEMO_TODAY + "T00:00:00Z");
  return Array.from({length: 14}, (_, i) => {
    const date = new Date(start.getTime() + (i + 1) * 86400000);
    return profile.days.includes(date.getUTCDay()) ? date.toISOString().slice(0, 10) : "";
  }).filter(Boolean);
}
export function availableBookingSlots(appointments: Appointment[], profile: ClinicProfile,
  patientId: string, practitionerId: string, date: string): string[] {
  if (!bookingDates(profile).includes(date) || !bookablePractitioners.some(p => p.id === practitionerId) ||
      !patients.some(p => p.id === patientId)) return [];
  const slots: string[] = [];
  const opening = minutes(profile.opens);
  const closing = minutes(profile.closes);
  if (!Number.isFinite(opening) || !Number.isFinite(closing)) return slots;
  for (let start = opening; start + 30 <= closing; start += 30) {
    const collision = appointments.some(a => a.date === date &&
      a.status !== "Cancelled" && a.status !== "No-show" &&
      (a.practitionerId === practitionerId || a.patientId === patientId) &&
      start < minutes(a.time) + 30 && minutes(a.time) < start + 30);
    if (!collision) slots.push(clock(start));
  }
  return slots;
}
export function createDemoBooking(appointments: Appointment[], request: BookingRequest, profile: ClinicProfile): BookingResult {
  const practitioner = bookablePractitioners.find(p => p.id === request.practitionerId);
  if (!practitioner || !availableBookingSlots(appointments, profile, request.patientId, request.practitionerId, request.date).includes(request.time)) {
    return {ok: false, error: "This slot is not available. Choose another consultation time."};
  }
  const number = appointments.reduce((max, item) => Math.max(max, Number(item.id.split("-")[1]) || 0), 30121) + 1;
  return {ok: true, appointment: { id: `APT-${number}`, ...request, type: `${practitioner.department} consultation`,
    status: "Scheduled", location: "Demo clinic — room to be assigned" }};
}
export const defaultBookingPatient = PERSONA_PATIENT_ID;
