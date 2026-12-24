import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { toast } from "sonner";
import { portalVisitAction, getPortalAvailability } from "@/lib/portal.functions";
import {
  candidateSlots,
  canBook,
  canReadLiveAvailability,
  calendarDayPlus,
  clinicDate,
  type CandidateSlot,
} from "@/lib/portal-appointments";
import type { PortalWorkspace as W } from "@/lib/portal-types";
import type { VisitRow } from "@/lib/visit-actions";

type Props = { w: W; refresh: () => void };
type Visit = W["appointments"][number];
const field = "block w-full rounded-md border bg-background p-2 mt-1";
const format = (s: string, tz: string) =>
  new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz });
const failed =
  "Request not confirmed. Refresh records and check the current status before retrying.";

export function MoveVisit({ w, visit, refresh }: { visit: Visit } & Props) {
  const [open, show] = useState(false);
  const [date, setDay] = useState("");
  const [selected, select] = useState("");
  const [slots, setSlots] = useState<CandidateSlot[]>([]);
  const [loading, load] = useState(false);
  const [busy, save] = useState(false);
  const [error, warn] = useState("");
  const clinic = w.clinic;
  const doctor = w.practitioners.find(
    (d) => d.id === visit.practitionerId && d.isActive && d.isBookable,
  );
  const allowed = !!(
    clinic &&
    doctor &&
    canBook(w.role) &&
    w.organization.isFictional &&
    visit.patientId &&
    ["confirmed", "scheduled"].includes(visit.status) &&
    (Date.parse(visit.startsAt) > Date.now() || w.role === "operations_staff") &&
    !visit.queueToken
  );
  const staff = canReadLiveAvailability(w.role);
  useEffect(() => {
    if (!open || !date || !allowed || !clinic || !doctor || !visit.patientId) return;
    let current = true;
    async function get() {
      load(true);
      try {
        let options: CandidateSlot[];
        if (staff) {
          const result = await getPortalAvailability({
            data: {
              organizationId: w.organization.id,
              patientId: visit.patientId!,
              practitionerId: doctor!.id,
              month: date.slice(0, 7),
            },
          });
          if (!result.ok) throw new Error();
          options =
            result.days.find((d) => d.date === date)?.slots.filter((s) => s.available) ?? [];
        } else options = candidateSlots(clinic!, date, doctor!.durationMinutes);
        if (current)
          setSlots(options.filter((s) => Date.parse(s.startsAt) !== Date.parse(visit.startsAt)));
      } catch {
        if (current) warn("Unable to load times. Choose a date again.");
      } finally {
        if (current) load(false);
      }
    }
    void get();
    return () => {
      current = false;
    };
  }, [
    date,
    open,
    allowed,
    clinic,
    doctor,
    visit.patientId,
    visit.startsAt,
    staff,
    w.organization.id,
  ]);
  if (!allowed || !clinic) return null;
  const today = clinicDate(new Date(), clinic.timezone);
  function changeDate(next: string) {
    setDay(next);
    select("");
    warn("");
    setSlots([]);
  }
  async function submit() {
    if (
      busy ||
      loading ||
      !slots.some((s) => s.startsAt === selected) ||
      !window.confirm(
        "Move " +
          visit.patientName +
          "’s visit with " +
          visit.practitionerName +
          " from " +
          format(visit.startsAt, clinic!.timezone) +
          " to " +
          format(selected, clinic!.timezone) +
          "? Visit pre-registration will reset.",
      )
    )
      return;
    save(true);
    warn("");
    try {
      const result = await portalVisitAction({
        data: {
          kind: "move",
          organizationId: w.organization.id,
          appointmentId: visit.id,
          expectedStart: visit.startsAt,
          startsAt: selected,
        },
      });
      if (!result.ok) {
        warn(result.error);
        return;
      }
      show(false);
      toast.success("Appointment rescheduled");
      refresh();
    } catch {
      warn(failed);
    } finally {
      save(false);
    }
  }
  return (
    <div className="mt-3 text-sm">
      {!open ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            changeDate("");
            show(true);
          }}
        >
          Reschedule
        </Button>
      ) : (
        <div className="space-y-3 bg-muted/30 p-3 rounded-lg">
          <p>
            Keep the same doctor and booking status. Visit pre-registration resets after a move.
          </p>
          <label className="block">
            New date · {clinic.timezone}
            <input
              className={field}
              type="date"
              min={today}
              max={calendarDayPlus(today, 365)}
              value={date}
              disabled={busy}
              onChange={(e) => changeDate(e.target.value)}
            />
          </label>
          {loading ? (
            <p role="status">Checking times…</p>
          ) : slots.length ? (
            <label className="block">
              New time
              <select
                className={field}
                value={selected}
                disabled={busy}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Choose a time</option>
                {slots.map((s) => (
                  <option key={s.startsAt} value={s.startsAt}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          ) : date && !error ? (
            <p>No other times found for this date.</p>
          ) : null}
          <p>
            {staff
              ? "Availability can change."
              : "Times follow clinic hours. Availability is checked when you confirm."}{" "}
            A conflict leaves your current appointment in place.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" disabled={!selected || busy || loading} onClick={() => void submit()}>
              Review new time
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => show(false)}>
              Keep current time
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function VisitPanel({ w, refresh, queue = false }: Props & { queue?: boolean }) {
  const [rows, setRows] = useState<VisitRow[]>([]);
  const [error, warn] = useState("");
  const [busy, save] = useState(false);
  const [version, reload] = useState(0);
  const [loading, load] = useState(true);
  const patient = w.role === "patient";
  const organizationId = w.organization.id;
  const allowed = w.organization.isFictional && canBook(w.role) && (!queue || patient);
  useEffect(() => {
    if (!allowed) return;
    let live = true,
      pending = false;
    async function read() {
      if (pending) return;
      pending = true;
      try {
        const data = await portalVisitAction({
          data: { kind: "list", organizationId },
        });
        if (!live) return;
        if (!data.ok) {
          warn(data.error);
          setRows([]);
          return;
        }
        setRows(data.rows);
        warn("");
      } catch {
        if (live) {
          setRows([]);
          warn("Visit updates unavailable. Please refresh.");
        }
      } finally {
        pending = false;
        if (live) load(false);
      }
    }
    load(true);
    void read();
    const timer = queue
      ? window.setInterval(() => {
          if (!document.hidden) void read();
        }, 15000)
      : undefined;
    const resume = () => {
      if (!document.hidden) void read();
    };
    if (queue) document.addEventListener("visibilitychange", resume);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", resume);
      window.clearInterval(timer);
    };
  }, [organizationId, queue, allowed, version]);
  if (!allowed) return null;
  const visible = rows.filter((row) =>
    queue
      ? row.position !== null
      : ["scheduled", "confirmed"].includes(row.status) &&
        (patient || row.registration === "Submitted"),
  );
  async function submit(row: VisitRow) {
    if (
      busy ||
      !window.confirm(
        patient
          ? "Send these details to reception for this visit?"
          : "Approve this visit and verify the patient's registration?",
      )
    )
      return;
    save(true);
    warn("");
    try {
      const result = await portalVisitAction({
        data: {
          organizationId: w.organization.id,
          appointmentId: row.id,
          expectedStart: row.start,
          version: row.version,
          kind: patient ? "submit" : "review",
        },
      });
      if (!result.ok) {
        warn(result.error);
        return;
      }
      toast.success(patient ? "Sent for review" : "Registration approved");
      reload((x) => x + 1);
      refresh();
    } catch {
      warn(failed);
    } finally {
      save(false);
    }
  }
  return (
    <SectionCard
      title={
        queue
          ? "Your queue position"
          : patient
            ? "Pre-register for a visit"
            : "Visit registrations to review"
      }
      description={
        queue
          ? "Updated every 15 seconds while visible. Position follows token order for your doctor today. Staff may call patients in another order."
          : patient
            ? "Check your details before submitting. Contact reception for corrections."
            : "Review patient details before approving. Approval also verifies the patient record."
      }
    >
      <div className="space-y-3 text-sm">
        {error && <p role="alert">{error}</p>}
        {loading ? (
          <p role="status">Loading visits…</p>
        ) : !visible.length && !error ? (
          <p>{queue ? "No active queue position." : "No visits awaiting action."}</p>
        ) : (
          visible.map((row) => {
            const visit = w.appointments.find((a) => a.id === row.id);
            const person = w.patients.find((p) => p.id === visit?.patientId);
            if (!visit || !person || Date.parse(visit.startsAt) !== Date.parse(row.start))
              return <p key={row.id}>Visit changed. Refresh records.</p>;
            return (
              <div key={row.id} className="border rounded-lg p-3 space-y-2">
                <p className="font-medium">
                  {visit.practitionerName} ·{" "}
                  {format(row.start, w.clinic?.timezone ?? "Asia/Kolkata")}
                </p>
                {queue ? (
                  <p role="status">
                    Position <strong>{row.position}</strong> · {row.position! - 1} ahead ·{" "}
                    {row.token}
                  </p>
                ) : (
                  <>
                    <p>
                      {row.name} · {person.recordNumber} · {row.phone ?? "No phone"} ·{" "}
                      {row.email ?? "No email"}
                    </p>
                    <p>
                      {patient &&
                      person.registration === "Complete" &&
                      row.registration === "Not submitted"
                        ? "Already verified. Confirming unchanged details again is optional."
                        : row.registration}
                    </p>
                    {(!patient ||
                      ["Not submitted", "Details changed"].includes(row.registration)) && (
                      <Button size="sm" disabled={busy} onClick={() => void submit(row)}>
                        {patient ? "Confirm my details" : "Review and approve"}
                      </Button>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
        {error && (
          <Button variant="outline" disabled={busy} onClick={() => refresh()}>
            Reload visits
          </Button>
        )}
      </div>
    </SectionCard>
  );
}
