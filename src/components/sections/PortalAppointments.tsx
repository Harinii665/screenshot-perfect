import { useState, type FormEvent } from "react";
import { CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { bookPortalAppointment, changePortalAppointment } from "@/lib/portal.functions";
import {
  appointmentChanges,
  calendarDayPlus,
  candidateSlots,
  canBook,
  clinicDate,
  type AppointmentChange,
} from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

type Appointment = PortalWorkspace["appointments"][number];
const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const label = "block space-y-1 text-sm font-medium";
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
    w.patients.length > 0 &&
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
      <Dialog open={booking} onOpenChange={setBooking}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Book an appointment</DialogTitle>
            <DialogDescription>
              Fictional booking at {w.clinic?.name ?? w.organization.name}. The selected time is
              checked against the live database before it is reserved.
            </DialogDescription>
          </DialogHeader>
          {booking && (
            <BookingForm
              workspace={w}
              onSaved={() => {
                setBooking(false);
                toast.success("Appointment booked");
                refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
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

export function BookingForm({
  workspace: w,
  onSaved,
}: {
  workspace: PortalWorkspace;
  onSaved: () => void;
}) {
  const clinic = w.clinic;
  const [patientId, setPatientId] = useState(w.role === "patient" ? (w.patients[0]?.id ?? "") : "");
  const [practitionerId, setPractitionerId] = useState("");
  const [day, setDay] = useState("");
  const [start, setStart] = useState("");
  const [type, setType] = useState("Consultation");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const practitioners = w.practitioners.filter((p) => p.isActive && p.isBookable);
  const practitioner = practitioners.find((p) => p.id === practitionerId);
  const today = clinic ? clinicDate(new Date(), clinic.timezone) : "";
  const slots =
    clinic && practitioner ? candidateSlots(clinic, day, practitioner.durationMinutes) : [];
  const selected = slots.find((s) => s.startsAt === start);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      !clinic ||
      !patientId ||
      !practitioner ||
      !selected ||
      !type.trim() ||
      busy ||
      !canBook(w.role)
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await bookPortalAppointment({
        data: {
          organizationId: w.organization.id,
          patientId,
          practitionerId: practitioner.id,
          startsAt: selected.startsAt,
          type: type.trim(),
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSaved();
    } catch {
      setError("Unable to complete booking. Refresh appointments before retrying.");
    } finally {
      setBusy(false);
    }
  }
  if (!clinic || !canBook(w.role)) return <p className="text-sm">Booking is not available.</p>;
  return (
    <form className="space-y-4" onSubmit={submit}>
      {w.role === "patient" ? (
        <p className="rounded-md bg-muted p-3 text-sm">
          <strong>Patient:</strong>{" "}
          {w.patients.find((p) => p.id === patientId)?.name ?? "No linked patient"}
        </p>
      ) : (
        <label className={label}>
          Patient
          <select
            className={field}
            value={patientId}
            onChange={(e) => setPatientId(e.target.value)}
            required
            disabled={busy}
          >
            <option value="">Choose patient</option>
            {w.patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.recordNumber}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={label}>
        Practitioner
        <select
          className={field}
          value={practitionerId}
          onChange={(e) => {
            setPractitionerId(e.target.value);
            setStart("");
            setError("");
          }}
          required
          disabled={busy}
        >
          <option value="">Choose practitioner</option>
          {practitioners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.specialty}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Date <span className="font-normal text-muted-foreground">({clinic.timezone})</span>
        <input
          aria-label="Date"
          type="date"
          className={field}
          min={today}
          max={calendarDayPlus(today, 365)}
          value={day}
          required
          disabled={busy || !practitioner}
          onChange={(e) => {
            setDay(e.target.value);
            setStart("");
            setError("");
          }}
        />
      </label>
      <label className={label}>
        Requested time
        <select
          className={field}
          value={start}
          onChange={(e) => setStart(e.target.value)}
          required
          disabled={!slots.length || busy}
        >
          <option value="">Choose time</option>
          {slots.map((s) => (
            <option key={s.startsAt} value={s.startsAt}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {day && practitioner && slots.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No clinic-hour times on this date. Choose another day.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {practitioner ? practitioner.durationMinutes + "-minute appointment. " : ""}Times follow
        clinic hours; final availability is checked when you book.
      </p>
      <label className={label}>
        Appointment type
        <input
          className={field}
          value={type}
          onChange={(e) => setType(e.target.value)}
          maxLength={120}
          required
          disabled={busy}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        className="w-full"
        disabled={busy || !patientId || !practitioner || !selected || !type.trim()}
        type="submit"
      >
        {busy ? "Booking…" : "Book appointment"}
      </Button>
    </form>
  );
}
