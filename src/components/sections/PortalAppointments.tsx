import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PortalPatientDialog } from "@/components/shared/PortalPatientDialog";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { changePortalAppointment } from "@/lib/portal.functions";
import { canRegisterPatient } from "@/lib/portal-registration";
import { appointmentChanges, canBook, type AppointmentChange } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

type Appointment = PortalWorkspace["appointments"][number];
const statusLabel = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ");

export function PortalAppointments({
  workspace: w,
  refresh,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
}) {
  const [booking, setBooking] = useState(false);
  const [pending, setPending] = useState<{
    appointment: Appointment;
    status: AppointmentChange;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = Date.now();
  const upcoming = w.appointments
    .filter((a) => Date.parse(a.startsAt) > now && ["scheduled", "confirmed"].includes(a.status))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const other = w.appointments.filter((a) => !upcoming.includes(a));
  const allowBooking =
    canBook(w.role) &&
    !!w.clinic &&
    (w.patients.length > 0 || (w.organization.isFictional && canRegisterPatient(w.role))) &&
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
  function list(heading: string, items: Appointment[]) {
    return (
      <SectionCard title={heading}>
        {items.length ? (
          <ul aria-label={heading} className="space-y-3">
            {items.map((a) => (
              <li key={a.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{a.type}</p>
                  <StatusBadge status={statusLabel(a.status)} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {w.role !== "patient" ? a.patientName + " · " : ""}
                  {a.practitionerName}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(a.startsAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: w.clinic?.timezone ?? "Asia/Kolkata",
                  })}{" "}
                  · {a.location}
                </p>
                {appointmentChanges(w.role, a.status).length > 0 && (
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
      </SectionCard>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Times are shown in {w.clinic?.timezone ?? "Asia/Kolkata"}. Changes are saved in this
          organisation.
        </p>
        {canBook(w.role) && (
          <Button disabled={!allowBooking || busy} onClick={() => setBooking(true)}>
            <CalendarPlus aria-hidden="true" /> Book new appointment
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
      <div className="grid gap-4 xl:grid-cols-2">
        {list("Upcoming appointments", upcoming)}
        {list("Other appointments", other)}
      </div>
      {booking && (
        <PortalPatientDialog
          workspace={w}
          initialMode="booking"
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
