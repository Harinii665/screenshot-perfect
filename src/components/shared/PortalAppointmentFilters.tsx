import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  appointmentStatuses,
  appointmentStatusLabel,
  defaultAppointmentFilters,
  hasAppointmentFilters,
  type AppointmentFilters,
  type AppointmentDateFilter,
  type AppointmentSort,
} from "@/lib/portal-appointment-search";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full min-w-0 rounded-md border bg-background p-2.5 text-sm";
const label = "block min-w-0 space-y-1.5 text-xs font-medium text-muted-foreground";
const presets: { value: AppointmentDateFilter; label: string }[] = [
  { value: "all", label: "All dates" },
  { value: "today", label: "Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "week", label: "This week" },
  { value: "upcoming", label: "Upcoming" },
];

export function PortalAppointmentFilters({
  workspace: w,
  value,
  onChange,
  matches,
  total,
}: {
  workspace: PortalWorkspace;
  value: AppointmentFilters;
  onChange: (filters: AppointmentFilters) => void;
  matches: number;
  total: number;
}) {
  const set = (changes: Partial<AppointmentFilters>) => onChange({ ...value, ...changes });
  const partialAppointments =
    (w.appointmentsTotal ?? w.appointments.length) > w.appointments.length;
  const partialPatients = (w.patientsTotal ?? w.patients.length) > w.patients.length;
  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            aria-label="Search appointments"
            placeholder={
              w.role === "patient"
                ? "Search doctor or appointment type"
                : "Search patient name, patient ID or doctor"
            }
            className={field + " pl-9"}
            value={value.query}
            onChange={(e) => set({ query: e.target.value })}
            maxLength={120}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasAppointmentFilters(value)}
          onClick={() => onChange({ ...defaultAppointmentFilters })}
        >
          <X aria-hidden="true" /> Clear filters
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Appointment date shortcuts">
        {presets.map((preset) => (
          <Button
            key={preset.value}
            type="button"
            size="sm"
            variant={value.dateFilter === preset.value ? "default" : "outline"}
            aria-pressed={value.dateFilter === preset.value}
            onClick={() => set({ dateFilter: preset.value, date: "" })}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className={label}>
          Appointment date
          <input
            type="date"
            className={field + " font-normal text-foreground"}
            value={value.date}
            onChange={(e) =>
              set({ date: e.target.value, dateFilter: e.target.value ? "date" : "all" })
            }
          />
        </label>
        <label className={label}>
          Practitioner
          <select
            className={field + " font-normal text-foreground"}
            value={value.practitionerId}
            onChange={(e) => set({ practitionerId: e.target.value })}
          >
            <option value="">All practitioners</option>
            {w.practitioners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Department
          <select
            className={field + " font-normal text-foreground"}
            value={value.departmentId}
            onChange={(e) => set({ departmentId: e.target.value })}
          >
            <option value="">All departments</option>
            {(w.departments ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Status
          <select
            className={field + " font-normal text-foreground"}
            value={value.status}
            onChange={(e) => set({ status: e.target.value })}
          >
            <option value="">All statuses</option>
            {appointmentStatuses.map((status) => (
              <option key={status} value={status}>
                {appointmentStatusLabel(status)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Sort by
          <select
            className={field + " font-normal text-foreground"}
            value={value.sort}
            onChange={(e) => set({ sort: e.target.value as AppointmentSort })}
          >
            <option value="visit">Upcoming first</option>
            <option value="earliest">Earliest first</option>
            <option value="latest">Latest first</option>
          </select>
        </label>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {matches} of {total} loaded appointments match
      </p>
      {(partialAppointments || partialPatients) && (
        <p role="alert" className="rounded-md border border-warning/30 bg-warning/10 p-2 text-xs">
          {partialAppointments && (
            <>
              Loaded {w.appointments.length} of {w.appointmentsTotal} authorised appointments.{" "}
            </>
          )}
          {partialPatients && (
            <>
              Loaded {w.patients.length} of {w.patientsTotal} authorised patient records.{" "}
            </>
          )}
          Search results may be incomplete. This test workspace uses a bounded record snapshot.
        </p>
      )}
    </div>
  );
}
