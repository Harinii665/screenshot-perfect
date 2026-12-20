import { calendarDayPlus, clinicDate } from "./portal-appointments";
import type { PortalWorkspace } from "./portal-types";

export type PortalAppointment = PortalWorkspace["appointments"][number];
export type AppointmentDateFilter = "all" | "today" | "tomorrow" | "week" | "upcoming" | "date";
export type AppointmentSort = "visit" | "earliest" | "latest";
export type AppointmentFilters = {
  query: string;
  dateFilter: AppointmentDateFilter;
  date: string;
  practitionerId: string;
  departmentId: string;
  status: string;
  sort: AppointmentSort;
};

export const defaultAppointmentFilters: AppointmentFilters = {
  query: "",
  dateFilter: "all",
  date: "",
  practitionerId: "",
  departmentId: "",
  status: "",
  sort: "visit",
};

export const appointmentStatuses = [
  "scheduled",
  "confirmed",
  "checked_in",
  "waiting",
  "in_consultation",
  "completed",
  "cancelled",
  "no_show",
] as const;

export const appointmentStatusLabel = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ");

export function isUpcomingAppointment(a: PortalAppointment, now: Date) {
  return (
    Date.parse(a.startsAt) > now.getTime() && (a.status === "scheduled" || a.status === "confirmed")
  );
}

export function hasAppointmentFilters(f: AppointmentFilters) {
  return !!(
    f.query.trim() ||
    f.dateFilter !== "all" ||
    f.practitionerId ||
    f.departmentId ||
    f.status ||
    f.sort !== "visit"
  );
}

export function filterPortalAppointments(
  appointments: PortalAppointment[],
  filters: AppointmentFilters,
  timezone: string,
  role: PortalWorkspace["role"],
  now = new Date(),
) {
  const today = clinicDate(now, timezone);
  const tomorrow = calendarDayPlus(today, 1);
  const dayOfWeek = new Date(today + "T00:00:00Z").getUTCDay();
  const weekStart = calendarDayPlus(today, -((dayOfWeek + 6) % 7));
  const weekEnd = calendarDayPlus(weekStart, 7);
  const terms = filters.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return appointments
    .filter((a) => {
      const searchable = [
        ...(role !== "patient" ? [a.patientName, a.patientRecordNumber ?? ""] : []),
        a.practitionerName,
        a.type,
        a.departmentName ?? "",
        a.location,
        a.queueToken ?? "",
      ]
        .join(" ")
        .toLocaleLowerCase();
      if (!terms.every((term) => searchable.includes(term))) return false;
      if (filters.practitionerId && a.practitionerId !== filters.practitionerId) return false;
      if (filters.departmentId && a.departmentId !== filters.departmentId) return false;
      if (filters.status && a.status !== filters.status) return false;
      if (filters.dateFilter === "all") return true;
      if (filters.dateFilter === "upcoming") return isUpcomingAppointment(a, now);
      const date = clinicDate(new Date(a.startsAt), timezone);
      if (!date) return false;
      switch (filters.dateFilter) {
        case "today":
          return date === today;
        case "tomorrow":
          return date === tomorrow;
        case "week":
          return date >= weekStart && date < weekEnd;
        case "date":
          return date === filters.date;
      }
    })
    .sort((a, b) => {
      const at = Date.parse(a.startsAt),
        bt = Date.parse(b.startsAt);
      if (!Number.isFinite(at)) return Number.isFinite(bt) ? 1 : a.id.localeCompare(b.id);
      if (!Number.isFinite(bt)) return -1;
      if (filters.sort === "visit") {
        const au = isUpcomingAppointment(a, now),
          bu = isUpcomingAppointment(b, now);
        if (au !== bu) return au ? -1 : 1;
        return (au ? at - bt : bt - at) || a.id.localeCompare(b.id);
      }
      return (filters.sort === "latest" ? bt - at : at - bt) || a.id.localeCompare(b.id);
    });
}
