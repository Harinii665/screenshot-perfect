import { care } from "@/lib/continuity";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { PortalAvailabilityCalendar } from "@/components/shared/PortalAvailabilityCalendar";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { bookPortalAppointment, getPortalAvailability } from "@/lib/portal.functions";
import {
  calendarDayPlus,
  candidateSlots,
  canBook,
  canReadLiveAvailability,
  clinicDate,
  type MonthAvailability,
} from "@/lib/portal-appointments";
import { sameDayPatientAppointments } from "@/lib/portal-loaded-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const label = "block space-y-1 text-sm font-medium";
type Patient = PortalWorkspace["patients"][number];

export function BookingForm({
  workspace: w,
  onSaved,
  fixedPatient,
  fixedType,
  plan,
  onRegister,
  onBusy,
}: {
  workspace: PortalWorkspace;
  onSaved: (appointmentId: string) => void;
  fixedPatient?: Patient | undefined;
  plan?: import("@/lib/continuity").Plan | undefined;
  fixedType?: string | undefined;
  onRegister?: (() => void) | undefined;
  onBusy?: (busy: boolean) => void;
}) {
  const clinic = w.clinic;
  const [patientId, setPatientId] = useState(
    w.role === "patient" ? (w.patients[0]?.id ?? "") : (fixedPatient?.id ?? ""),
  );
  const [practitionerId, setPractitionerId] = useState(plan?.provider ?? "");

  const today = clinic ? clinicDate(new Date(), clinic.timezone) : "";
  const [day, setDay] = useState(plan && plan.date >= today ? plan.date : plan ? today : "");
  const [month, setMonth] = useState((day || today).slice(0, 7));
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{
    key: string;
    availability: MonthAvailability | null;
    error: string;
  } | null>(null);
  const [start, setStart] = useState("");
  const [type, setType] = useState(fixedType ?? "Consultation");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const practitioners = w.practitioners.filter((p) => p.isActive && p.isBookable);
  const patient =
    w.role === "patient"
      ? plan
        ? w.patients.find((p) => p.id === plan.patient)
        : w.patients[0]
      : (fixedPatient ?? w.patients.find((p) => p.id === patientId));
  const practitioner = practitioners.find((p) => p.id === practitionerId);
  const staffAvailability = canReadLiveAvailability(w.role);
  const queryKey =
    staffAvailability && patient && practitioner && month
      ? JSON.stringify([w.organization.id, patient.id, practitioner.id, month, revision])
      : "";
  const current = queryKey && loaded?.key === queryKey ? loaded : null;
  const loading = !!queryKey && !current;
  const monthAvailability = current?.availability ?? null;
  const availabilityError = current?.error ?? "";
  const liveDay = monthAvailability?.days.find((d) => d.date === day);
  const slots = staffAvailability
    ? (liveDay?.slots ?? [])
    : clinic && practitioner
      ? candidateSlots(clinic, day, practitioner.durationMinutes).map((s) => ({
          ...s,
          available: true,
        }))
      : [];
  const existingVisits =
    clinic && patient
      ? sameDayPatientAppointments(w.appointments, patient.id, day, clinic.timezone)
      : [];
  const selected = slots.find((s) => s.startsAt === start && s.available);
  const organizationId = w.organization.id;
  const selectedPatientId = patient?.id;
  const selectedPractitionerId = practitioner?.id;
  useEffect(() => {
    if (!queryKey || !selectedPatientId || !selectedPractitionerId) return;
    let active = true;
    void getPortalAvailability({
      data: {
        organizationId,
        patientId: selectedPatientId,
        practitionerId: selectedPractitionerId,
        month,
      },
    })
      .then((result) => {
        if (!active) return;
        if (result.ok && result.month === month)
          setLoaded({ key: queryKey, availability: result, error: "" });
        else
          setLoaded({
            key: queryKey,
            availability: null,
            error: result.ok ? "Availability has changed. Refresh the calendar." : result.error,
          });
      })
      .catch(() => {
        if (active)
          setLoaded({
            key: queryKey,
            availability: null,
            error: "Availability could not be checked. Try refreshing the calendar.",
          });
      });
    return () => {
      active = false;
    };
  }, [queryKey, organizationId, selectedPatientId, selectedPractitionerId, month]);
  function refreshAvailability() {
    setStart("");
    setRevision((n) => n + 1);
  }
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
      if (plan) {
        const id = await care<string>(w.organization.id, "book", {
          id: plan.id,
          start: selected.startsAt,
        });
        onSaved(id);
        return;
      }
      const result = await bookPortalAppointment({
        data: {
          organizationId: w.organization.id,
          patientId: patient.id,
          practitionerId: practitioner.id,
          startsAt: selected.startsAt,
          type: (fixedType ?? type).trim(),
        },
      });
      if (!result.ok) {
        setError(result.error);
        if (staffAvailability) refreshAvailability();
        return;
      }
      onSaved(result.appointmentId);
    } catch {
      setError("Unable to complete booking. Refresh appointments before retrying.");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  if (!clinic || !today || !canBook(w.role))
    return <p className="text-sm">Booking is not available.</p>;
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
              setDay("");
              setStart("");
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
        disabled={busy || !!plan}
        onChange={(id) => {
          if (id !== practitionerId) {
            setPractitionerId(id);
            setDay("");
            setStart("");
            setError("");
          }
        }}
      />
      {staffAvailability ? (
        <>
          {!patient || !practitioner ? (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              Select a patient and practitioner to see available dates and times.
            </p>
          ) : (
            <PortalAvailabilityCalendar
              month={month}
              minMonth={today.slice(0, 7)}
              maxMonth={calendarDayPlus(today, 365).slice(0, 7)}
              availability={monthAvailability}
              day={day}
              loading={loading}
              error={availabilityError}
              disabled={busy}
              onMonth={(value) => {
                setMonth(value);
                setDay("");
                setStart("");
                setError("");
              }}
              onDay={(value) => {
                setDay(value);
                setStart("");
                setError("");
              }}
              onRefresh={refreshAvailability}
            />
          )}
          {day && !loading && liveDay && (
            <div className="space-y-2" role="group" aria-label="Requested time">
              <p className="text-sm font-medium">
                Requested time{" "}
                <span className="font-normal text-muted-foreground">({clinic.timezone})</span>
              </p>
              {slots.length ? (
                <div className="grid grid-cols-3 gap-2">
                  {slots.map((s) => (
                    <button
                      key={s.startsAt}
                      type="button"
                      aria-label={s.label + (s.available ? " — Available" : " — Unavailable")}
                      aria-pressed={selected?.startsAt === s.startsAt}
                      disabled={busy || !s.available}
                      onClick={() => {
                        setStart(s.startsAt);
                        setError("");
                      }}
                      className={
                        "rounded-md border py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring " +
                        (s.available
                          ? "hover:bg-accent"
                          : "bg-muted text-muted-foreground opacity-65") +
                        (selected?.startsAt === s.startsAt
                          ? " border-primary bg-accent ring-1 ring-primary"
                          : "")
                      }
                    >
                      <span className="block font-medium">{s.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {s.available ? "Available" : "Unavailable"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No available times. Choose another date.
                </p>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {monthAvailability ? monthAvailability.durationMinutes + "-minute appointment. " : ""}
            Availability follows clinic hours and existing appointments for this patient and
            practitioner; the database checks again when you book.
          </p>
        </>
      ) : (
        <>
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
            clinic hours; final availability is checked when you book. Other patients’ bookings are
            not visible here.
          </p>
        </>
      )}
      {existingVisits.length > 0 && (
        <div
          role="status"
          className="space-y-2 rounded-md border border-warning/30 bg-warning/5 p-3 text-sm"
        >
          <p className="font-medium">Existing appointments on this date</p>
          <ul className="space-y-1 text-xs">
            {existingVisits.map((a) => (
              <li key={a.id}>
                {a.practitionerName} ·{" "}
                {new Date(a.startsAt).toLocaleTimeString("en-IN", {
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: clinic.timezone,
                })}{" "}
                · {a.type}
                {a.practitionerId === practitionerId ? " (same practitioner)" : ""}
              </li>
            ))}
          </ul>
          <p>
            Review the loaded appointments before booking another visit. Additional visits are
            allowed; final availability is checked by the database.
          </p>
        </div>
      )}
      <label className={label}>
        Appointment type
        <input
          className={field}
          value={fixedType ?? type}
          onChange={(e) => setType(e.target.value)}
          readOnly={!!fixedType}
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
