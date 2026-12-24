import { MoveVisit } from "./VisitPanel";
import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PortalAppointmentFilters } from "@/components/shared/PortalAppointmentFilters";
import { PortalPatientDialog } from "@/components/shared/PortalPatientDialog";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { changePortalAppointment } from "@/lib/portal.functions";
import { canRegisterPatient } from "@/lib/portal-registration";
import { appointmentChanges, canBook, type AppointmentChange } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";
import { followUpAppointments, FOLLOW_UP_TYPE } from "@/lib/portal-followups";
import {
  appointmentStatusLabel,
  defaultAppointmentFilters,
  filterPortalAppointments,
  hasAppointmentFilters,
  isUpcomingAppointment,
  type AppointmentFilters,
} from "@/lib/portal-appointment-search";

type Appointment = PortalWorkspace["appointments"][number];
const PAGE_SIZE = 20;
type ResultGroup = "upcoming" | "other" | "matches";

export function PortalAppointments({
  workspace: w,
  refresh,
  mode = "appointments",
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
  mode?: "appointments" | "follow-ups";
}) {
  const [booking, setBooking] = useState(false);
  const [pending, setPending] = useState<{
    appointment: Appointment;
    status: AppointmentChange;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Keep patient name and identifier search terms out of browser history and URLs.
  const [filters, setFilters] = useState<AppointmentFilters>({ ...defaultAppointmentFilters });
  const [pages, setPages] = useState<Record<ResultGroup, number>>({
    upcoming: 1,
    other: 1,
    matches: 1,
  });
  const now = new Date();
  const followUps = mode === "follow-ups";
  const source = followUps ? followUpAppointments(w) : w.appointments;
  const matches = filterPortalAppointments(
    source,
    filters,
    w.clinic?.timezone ?? "Asia/Kolkata",
    w.role,
    now,
  );
  const upcoming = matches.filter((a) => isUpcomingAppointment(a, now));
  const other = matches.filter((a) => !isUpcomingAppointment(a, now));
  const filtered = hasAppointmentFilters(filters);
  function changeFilters(value: AppointmentFilters) {
    setFilters(value);
    setPages({ upcoming: 1, other: 1, matches: 1 });
  }
  const allowBooking =
    canBook(w.role) &&
    !!w.clinic &&
    (w.patients.length > 0 ||
      (!followUps && w.organization.isFictional && canRegisterPatient(w.role))) &&
    w.practitioners.some((p) => p.isActive && p.isBookable);
  async function update() {
    if (!pending || busy) return;
    const { appointment, status } = pending;
    setPending(null);
    setBusy(true);
    setError("");
    try {
      const result = await changePortalAppointment({
        data: { organizationId: w.organization.id, appointmentId: appointment.id, status },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(status === "confirmed" ? "Appointment confirmed" : "Appointment cancelled");
      refresh();
    } catch {
      setError("Unable to update the appointment. Refresh records before retrying.");
    } finally {
      setBusy(false);
    }
  }
  function list(heading: string, items: Appointment[], group: ResultGroup) {
    const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const page = Math.min(pages[group], pageCount);
    const offset = (page - 1) * PAGE_SIZE;
    const shown = items.slice(offset, offset + PAGE_SIZE);
    return (
      <SectionCard
        title={heading}
        description={items.length + (items.length === 1 ? " appointment" : " appointments")}
      >
        {items.length ? (
          <ul aria-label={heading} className="space-y-3">
            {shown.map((a) => (
              <li key={a.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{a.type}</p>
                  <StatusBadge status={appointmentStatusLabel(a.status)} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {w.role !== "patient"
                    ? a.patientName +
                      (a.patientRecordNumber ? " · " + a.patientRecordNumber : "") +
                      " · "
                    : ""}
                  {a.practitionerName}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(a.startsAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: w.clinic?.timezone ?? "Asia/Kolkata",
                  })}{" "}
                  · {a.location}
                  {a.departmentName && a.departmentName !== "—" ? " · " + a.departmentName : ""}
                </p>
                {a.queueToken && (
                  <p className="mt-2 text-sm font-medium">Queue token: {a.queueToken}</p>
                )}
                {["scheduled", "confirmed"].includes(a.status) &&
                  Date.parse(a.startsAt) <= now.getTime() && (
                    <p className="text-sm my-2">
                      Start time passed. Confirm arrival with reception or book a new time.
                    </p>
                  )}
                <MoveVisit key={a.id + a.startsAt} visit={a} w={w} refresh={refresh} />
                {(w.role !== "patient" || Date.parse(a.startsAt) > now.getTime()) &&
                  appointmentChanges(w.role, a.status).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                      {appointmentChanges(w.role, a.status).map((status) => (
                        <Button
                          key={status}
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setPending({ appointment: a, status })}
                        >
                          {status === "confirmed" ? "Confirm" : "Cancel appointment"}
                        </Button>
                      ))}
                    </div>
                  )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No matching appointments.
          </p>
        )}
        {pageCount > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <span className="text-xs text-muted-foreground">
              {offset + 1}–{offset + shown.length} of {items.length}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={"Previous page of " + heading.toLowerCase()}
                disabled={page <= 1}
                onClick={() => setPages((p) => ({ ...p, [group]: page - 1 }))}
              >
                Previous
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {page} of {pageCount}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={"Next page of " + heading.toLowerCase()}
                disabled={page >= pageCount}
                onClick={() => setPages((p) => ({ ...p, [group]: page + 1 }))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </SectionCard>
    );
  }
  if (
    followUps &&
    (!w.organization.isFictional || !["doctor", "patient", "operations_staff"].includes(w.role))
  )
    return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {followUps
            ? "Track saved follow-up appointment bookings. Use the recommendation above to link a return visit, or create a separate follow-up. "
            : ""}
          Times are shown in {w.clinic?.timezone ?? "Asia/Kolkata"}.
        </p>
        {canBook(w.role) && (
          <Button disabled={!allowBooking || busy} onClick={() => setBooking(true)}>
            <CalendarPlus aria-hidden="true" />{" "}
            {followUps ? "Book follow-up appointment" : "Book new appointment"}
          </Button>
        )}
      </div>
      {canBook(w.role) && !allowBooking && (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">
          Booking requires a linked patient, configured clinic hours and an active bookable
          practitioner.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {w.clinic && (
        <p className="text-xs text-muted-foreground">
          Appointment times use {w.clinic.timezone}.{" "}
          {w.role === "patient"
            ? "Booking is confirmed only after the clinic system accepts your request."
            : ""}
        </p>
      )}
      <PortalAppointmentFilters
        workspace={w}
        value={filters}
        onChange={changeFilters}
        matches={matches.length}
        total={source.length}
      />
      {filtered ? (
        list(followUps ? "Matching follow-ups" : "Matching appointments", matches, "matches")
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {list(followUps ? "Upcoming follow-ups" : "Upcoming appointments", upcoming, "upcoming")}
          {list(followUps ? "Other follow-ups" : "Other appointments", other, "other")}
        </div>
      )}
      {booking && (
        <PortalPatientDialog
          workspace={w}
          initialMode="booking"
          fixedType={followUps ? FOLLOW_UP_TYPE : undefined}
          onClose={() => setBooking(false)}
          refresh={refresh}
        />
      )}
      <ConfirmDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending?.status === "cancelled" ? "Cancel appointment?" : "Confirm appointment?"}
        description={
          pending
            ? pending.appointment.type +
              " · " +
              pending.appointment.practitionerName +
              ". This changes the saved appointment."
            : ""
        }
        confirmLabel={
          pending?.status === "cancelled" ? "Confirm cancellation" : "Confirm appointment"
        }
        cancelLabel="Keep current status"
        destructive={pending?.status === "cancelled"}
        onConfirm={() => void update()}
      />
    </div>
  );
}
