import { z } from "zod";
import { calendarDayPlus, clinicDate } from "./portal-appointments";
import { appointmentStatusLabel, isUpcomingAppointment } from "./portal-appointment-search";
import type { PublishedVisitSummary } from "./portal-documentation";
import type { ActionResult, PortalWorkspace } from "./portal-types";

export const reminderInput = z.object({ organizationId: z.uuid() }).strict();
export type PatientReminder = {
  key: string;
  category: "visit" | "care";
  title: string;
  detail: string;
  date?: string | undefined;
  status?: string;
  section:
    "appointments" | "follow-ups" | "visit-status" | "digital-registration" | "visit-history";
};
export type PatientReminderFeed = {
  items: PatientReminder[];
  total: number;
  partial: boolean;
  summariesUnavailable: boolean;
};
export type PatientReminderService = (
  organizationId: string,
) => Promise<ActionResult<{ feed: PatientReminderFeed }>>;

// A record-derived inbox, not an event log or an outbound notification scheduler.
// It never invents sent dates, delivery states, read/unread or medical recommendations.
export function buildPatientReminders(
  w: PortalWorkspace,
  linkedIds: ReadonlySet<string>,
  summaries: PublishedVisitSummary[] | null,
  now: Date,
): PatientReminderFeed {
  if (w.role !== "patient" || !w.organization.isFictional)
    return { items: [], total: 0, partial: false, summariesUnavailable: true };
  const zone = w.clinic?.timezone ?? "Asia/Kolkata";
  const today = clinicDate(now, zone);
  if (!today) throw new Error("Invalid clinic timezone");
  const tomorrow = calendarDayPlus(today, 1);
  const lastUpcomingDay = calendarDayPlus(today, 7);
  const firstSummaryDay = calendarDayPlus(today, -30);
  const format = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  });
  const own = w.patients.filter((p) => linkedIds.has(p.id));
  const names = new Map(own.map((p) => [p.id, p.name]));
  const items: (PatientReminder & { priority: number; time: number })[] = [];
  const person = (id: string) => (own.length > 1 ? (names.get(id) ?? "") + " · " : "");
  for (const p of own) {
    if (p.registration.toLowerCase() !== "complete") {
      items.push({
        key: "registration:" + p.id,
        category: "care",
        title: "Registration review",
        detail:
          person(p.id) +
          "Recorded registration status: " +
          appointmentStatusLabel(p.registration) +
          ". Contact the hospital if assistance is needed.",
        status: appointmentStatusLabel(p.registration),
        section: "digital-registration",
        priority: 2,
        time: 0,
      });
    }
  }
  for (const a of w.appointments) {
    if (!a.patientId || !names.has(a.patientId)) continue;
    const time = Date.parse(a.startsAt);
    const validTime = Number.isFinite(time);
    const day = validTime ? clinicDate(new Date(time), zone) : "";
    const date = validTime ? format.format(new Date(time)) : undefined;
    const label =
      person(a.patientId) +
      (a.type || "Appointment") +
      " · " +
      (a.practitionerName || "Doctor not recorded");
    if (["checked_in", "waiting", "in_consultation"].includes(a.status)) {
      items.push({
        key: "active:" + a.id,
        category: "visit",
        title: "Visit status: " + appointmentStatusLabel(a.status),
        detail: label + (a.queueToken ? " · Recorded queue token: " + a.queueToken : ""),
        date,
        status: appointmentStatusLabel(a.status),
        section: "visit-status",
        priority: 0,
        time: validTime ? -time : 0,
      });
    } else if (
      validTime &&
      isUpcomingAppointment(a, now) &&
      day >= today &&
      day <= lastUpcomingDay
    ) {
      const followUp = /\bfollow[\s-]+up\b/iu.test(a.type);
      items.push({
        key: "upcoming:" + a.id,
        category: "visit",
        title:
          (day === today ? "Today: " : day === tomorrow ? "Tomorrow: " : "Upcoming ") +
          (followUp ? "follow-up" : "appointment"),
        detail: label + (a.location ? " · " + a.location : ""),
        date,
        status: appointmentStatusLabel(a.status),
        section: followUp ? "follow-ups" : "appointments",
        priority: 1,
        time,
      });
    } else if (validTime && a.status === "cancelled" && day >= today && day <= lastUpcomingDay) {
      items.push({
        key: "cancelled:" + a.id,
        category: "visit",
        title: "Cancelled appointment",
        detail: label + " · This is the recorded appointment time, not the time it was cancelled.",
        date,
        status: "Cancelled",
        section: "appointments",
        priority: 2,
        time,
      });
    }
  }
  for (const s of summaries ?? []) {
    if (!names.has(s.patientId)) continue;
    const time = Date.parse(s.publishedAt);
    if (!Number.isFinite(time) || time > now.getTime()) continue;
    const day = clinicDate(new Date(time), zone);
    if (day < firstSummaryDay || day > today) continue;
    items.push({
      key: "summary:" + s.appointmentId,
      category: "care",
      title: "Published consultation summary",
      detail:
        person(s.patientId) +
        (s.followUp.trim()
          ? "Your doctor released a summary and follow-up instructions."
          : "Your doctor released a consultation summary."),
      date: "Published " + format.format(new Date(time)),
      section: "visit-history",
      priority: 3,
      time: -time,
    });
  }
  items.sort((a, b) => a.priority - b.priority || a.time - b.time || a.key.localeCompare(b.key));
  const partial =
    (w.appointmentsTotal ?? w.appointments.length) > w.appointments.length || items.length > 40;
  return {
    items: items.slice(0, 40).map(({ priority: _priority, time: _time, ...item }) => item),
    total: items.length,
    partial,
    summariesUnavailable: summaries === null,
  };
}
