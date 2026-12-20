import type { AppRole, PortalWorkspace } from "./portal-types";

export type AppointmentChange = "confirmed" | "cancelled";
export type BookingRequest = {
  organizationId: string;
  patientId: string;
  practitionerId: string;
  startsAt: string;
  type: string;
};
export type AppointmentChangeRequest = {
  organizationId: string;
  appointmentId: string;
  status: AppointmentChange;
};

export function canBook(role: AppRole) {
  return role === "patient" || role === "operations_staff" || role === "administrator";
}
export function appointmentChanges(role: AppRole, status: string): AppointmentChange[] {
  if (!canBook(role)) return [];
  if (status === "scheduled") return ["confirmed", "cancelled"];
  if (status === "confirmed") return ["cancelled"];
  return [];
}

function clinicParts(when: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(when);
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    date: values["year"] + "-" + values["month"] + "-" + values["day"],
    time: values["hour"] + ":" + values["minute"],
  };
}

export function clinicDate(when: Date, timezone: string) {
  try {
    return clinicParts(when, timezone).date;
  } catch {
    return "";
  }
}

/** Convert a clinic-local date/time into an absolute instant, not the browser's time zone.
 * Verify the round trip to skip nonexistent daylight-saving times. */
export function clinicInstant(day: string, time: string, timezone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const wanted = Date.parse(day + "T" + time + ":00Z");
  if (!Number.isFinite(wanted)) return null;
  try {
    let instant = wanted;
    for (let i = 0; i < 4; i++) {
      const actual = clinicParts(new Date(instant), timezone);
      if (actual.date === day && actual.time === time) return new Date(instant);
      instant += wanted - Date.parse(actual.date + "T" + actual.time + ":00Z");
    }
    return null;
  } catch {
    return null;
  }
}
function minutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return (h ?? NaN) * 60 + (m ?? NaN);
}
function hhmm(n: number) {
  return String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
}
export type CandidateSlot = { label: string; startsAt: string };
/** Candidates follow the clinic's published hours. They are NOT an availability inventory;
 * the database alone checks overlapping appointments across patients atomically. */
export function candidateSlots(
  clinic: NonNullable<PortalWorkspace["clinic"]>,
  day: string,
  duration: number,
  now = new Date(),
): CandidateSlot[] {
  if (!day || !Number.isInteger(duration) || duration < 5 || duration > 240) return [];
  const date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || !clinic.workingDays.includes(date.getUTCDay())) return [];
  const open = minutes(clinic.opensAt),
    close = minutes(clinic.closesAt);
  if (
    !Number.isFinite(open) ||
    !Number.isFinite(close) ||
    open < 0 ||
    close > 1440 ||
    open >= close
  )
    return [];
  const slots: CandidateSlot[] = [];
  for (let t = open; t + duration <= close; t += duration) {
    const label = hhmm(t);
    const instant = clinicInstant(day, label, clinic.timezone);
    if (
      !instant ||
      instant.getTime() <= now.getTime() ||
      instant.getTime() > now.getTime() + 365 * 86400000
    )
      continue;
    // Skip slots where a timezone transition would move the end outside the local schedule.
    const end = clinicParts(new Date(instant.getTime() + duration * 60000), clinic.timezone);
    if (end.date !== day || minutes(end.time) > close || minutes(end.time) <= t) continue;
    slots.push({ label, startsAt: instant.toISOString() });
  }
  return slots;
}

export function calendarDayPlus(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
