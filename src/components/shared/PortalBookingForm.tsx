import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { bookPortalAppointment } from "@/lib/portal.functions";
import { calendarDayPlus, candidateSlots, canBook, clinicDate } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const label = "block space-y-1 text-sm font-medium";
type Patient = PortalWorkspace["patients"][number];

export function BookingForm({
  workspace: w,
  onSaved,
  fixedPatient,
  onRegister,
  onBusy,
}: {
  workspace: PortalWorkspace;
  onSaved: () => void;
  fixedPatient?: Patient | undefined;
  onRegister?: (() => void) | undefined;
  onBusy?: (busy: boolean) => void;
}) {
  const clinic = w.clinic;
  const [patientId, setPatientId] = useState(
    w.role === "patient" ? (w.patients[0]?.id ?? "") : (fixedPatient?.id ?? ""),
  );
  const [practitionerId, setPractitionerId] = useState("");
  const [day, setDay] = useState("");
  const [start, setStart] = useState("");
  const [type, setType] = useState("Consultation");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const practitioners = w.practitioners.filter((p) => p.isActive && p.isBookable);
  const patient =
    w.role === "patient"
      ? w.patients[0]
      : (fixedPatient ?? w.patients.find((p) => p.id === patientId));
  const practitioner = practitioners.find((p) => p.id === practitionerId);
  const today = clinic ? clinicDate(new Date(), clinic.timezone) : "";
  const slots =
    clinic && practitioner ? candidateSlots(clinic, day, practitioner.durationMinutes) : [];
  const selected = slots.find((s) => s.startsAt === start);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      !clinic ||
      !patient ||
      !practitioner ||
      !selected ||
      !type.trim() ||
      busy ||
      !canBook(w.role)
    )
      return;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      const result = await bookPortalAppointment({
        data: {
          organizationId: w.organization.id,
          patientId: patient.id,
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
      onBusy?.(false);
    }
  }
  if (!clinic || !canBook(w.role)) return <p className="text-sm">Booking is not available.</p>;
  return (
    <form className="space-y-4" onSubmit={submit}>
      {w.role === "patient" || fixedPatient ? (
        <div className="rounded-md bg-muted p-3 text-sm">
          <p className="font-medium">Patient</p>
          <p>{patient?.name ?? "No linked patient"}</p>
          {patient && <p className="text-xs text-muted-foreground">{patient.recordNumber}</p>}
        </div>
      ) : (
        <div className="space-y-2">
          <SearchablePicker
            label="Patient"
            placeholder="Search by name, patient ID or contact"
            options={w.patients.map((p) => ({
              id: p.id,
              name: p.name,
              detail: p.recordNumber + (p.birthDate ? " · DOB " + p.birthDate : ""),
              searchFields: [p.phone ?? "", p.email ?? ""],
            }))}
            value={patientId}
            onChange={(id) => {
              setPatientId(id);
              setError("");
            }}
            disabled={busy}
          />
          {onRegister && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onRegister}>
              Register new patient
            </Button>
          )}
        </div>
      )}
      <SearchablePicker
        label="Practitioner"
        placeholder="Search by practitioner or specialty"
        options={practitioners.map((p) => ({ id: p.id, name: p.name, detail: p.specialty }))}
        value={practitionerId}
        disabled={busy}
        onChange={(id) => {
          if (id !== practitionerId) {
            setPractitionerId(id);
            setStart("");
            setError("");
          }
        }}
      />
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
        disabled={busy || !patient || !practitioner || !selected || !type.trim()}
        type="submit"
      >
        {busy ? "Booking…" : "Book appointment"}
      </Button>
    </form>
  );
}
