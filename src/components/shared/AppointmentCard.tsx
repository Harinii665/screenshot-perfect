import { Clock, MapPin } from "lucide-react";
import type { ReactNode } from "react";

import { DEMO_TODAY, patientName, practitionerName, type Appointment } from "@/data/mock";
import { formatDate } from "@/lib/format";

import { StatusBadge } from "./StatusBadge";

export function AppointmentCard({
  appointment,
  perspective = "patient",
  actions,
  showPractitioner = false,
}: {
  appointment: Appointment;
  /** "patient" shows the practitioner; "staff" shows the patient. */
  perspective?: "patient" | "staff";
  actions?: ReactNode;
  showPractitioner?: boolean;
}) {
  const who =
    perspective === "patient"
      ? practitionerName(appointment.practitionerId)
      : `${patientName(appointment.patientId)} · ${appointment.patientId}`;
  const day = appointment.date === DEMO_TODAY ? "Today" : formatDate(appointment.date);
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{appointment.type}</p>
          <p className="truncate text-sm text-muted-foreground">{who}</p>
          {perspective === "staff" && showPractitioner && (
            <p className="truncate text-sm text-muted-foreground">{practitionerName(appointment.practitionerId)}</p>
          )}
        </div>
        <StatusBadge status={appointment.status} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden="true" />
          {day} · {appointment.time}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="size-3.5" aria-hidden="true" />
          {appointment.location}
        </span>
        <span className="font-mono">{appointment.id}</span>
      </div>
      {actions && <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">{actions}</div>}
    </div>
  );
}
