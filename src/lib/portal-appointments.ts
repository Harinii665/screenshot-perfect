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

const clinicFormatters = new Map<string, Intl.DateTimeFormat>();
function clinicParts(when: Date, timezone: string) {
  let formatter = clinicFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    if (clinicFormatters.size >= 16) clinicFormatters.clear();
    clinicFormatters.set(timezone, formatter);
  }
  const parts = formatter.formatToParts(when);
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

export function canReadLiveAvailability(role: AppRole) {
  return role === "operations_staff" || role === "administrator";
}

export type AvailabilityRequest = {
  organizationId: string;
  practitionerId: string;
  patientId: string;
  month: string;
};
export type AvailabilitySlot = CandidateSlot & { available: boolean };
export type AvailabilityDay = {
  date: string;
  state: "past" | "closed" | "unavailable" | "limited" | "available";
  slots: AvailabilitySlot[];
};
export type OccupiedRange = { startsAt: string; endsAt: string };
export type MonthAvailability = { month: string; days: AvailabilityDay[]; durationMinutes: number };

export function calendarMonthPlus(month: string, months: number) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return "";
  const date = new Date(month + "-01T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return "";
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

/** Same half-open intervals as the database: touching appointments do not overlap. */
export function buildMonthAvailability(
  clinic: NonNullable<PortalWorkspace["clinic"]>,
  month: string,
  duration: number,
  occupied: OccupiedRange[],
  now = new Date(),
): MonthAvailability {
  const today = clinicDate(now, clinic.timezone);
  const end = calendarMonthPlus(month, 1) + "-01";
  const max = calendarDayPlus(today, 365);
  const days: AvailabilityDay[] = [];
  if (
    !today ||
    !calendarMonthPlus(month, 0) ||
    month < today.slice(0, 7) ||
    month > max.slice(0, 7)
  ) {
    return { month, days, durationMinutes: duration };
  }
  const ranges = occupied.map((r) => ({
    start: Date.parse(r.startsAt),
    end: Date.parse(r.endsAt),
  }));
  // Invalid busy data must fail closed rather than appear free.
  if (
    ranges.some((r) => !Number.isFinite(r.start) || !Number.isFinite(r.end) || r.start >= r.end)
  ) {
    throw new Error("Invalid appointment time range");
  }
  for (let date = month + "-01"; date < end; date = calendarDayPlus(date, 1)) {
    const weekday = new Date(date + "T00:00:00Z").getUTCDay();
    const slots = (
      date < today || date > max ? [] : candidateSlots(clinic, date, duration, now)
    ).map((slot) => {
      const start = Date.parse(slot.startsAt);
      return {
        ...slot,
        available: !ranges.some((r) => r.start < start + duration * 60000 && r.end > start),
      };
    });
    const count = slots.filter((slot) => slot.available).length;
    const state =
      date < today || date > max
        ? "past"
        : !clinic.workingDays.includes(weekday)
          ? "closed"
          : count === 0
            ? "unavailable"
            : count < slots.length
              ? "limited"
              : "available";
    days.push({ date, state, slots });
  }
  return { month, days, durationMinutes: duration };
}
