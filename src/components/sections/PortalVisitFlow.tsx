import { useState } from "react";
import { ClipboardCheck, Search, Ticket, UserRoundCheck, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PortalRegistrationReview } from "@/components/shared/PortalRegistrationReview";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { clinicDate } from "@/lib/portal-appointments";
import {
  appointmentStatusLabel,
  defaultAppointmentFilters,
  filterPortalAppointments,
} from "@/lib/portal-appointment-search";
import { checkInPortalAppointment, markPortalAppointmentWaiting } from "@/lib/portal.functions";
import {
  canManageVisits,
  canMarkWaiting,
  checkInBlockReason,
  findVisitPatient,
  queueRank,
  type PortalVisit,
} from "@/lib/portal-visit";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const PAGE_SIZE = 20;

export function PortalVisitFlow({
  workspace: w,
  refresh,
  mode,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
  mode: "check-in" | "queue-centre";
}) {
  const timezone = w.clinic?.timezone ?? "UTC";
  const now = new Date();
  const today = clinicDate(now, timezone);
  // A blank override means today, so a tab left open across midnight updates on render.
  const [dayOverride, setDayOverride] = useState<string | null>(null);
  const day = dayOverride ?? today;
  const [query, setQuery] = useState("");
  const [practitionerId, setPractitionerId] = useState("");
  const [page, setPage] = useState(1);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [pending, setPending] = useState<PortalVisit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isCheckIn = mode === "check-in";
  const reviewPatient = w.patients.find((p) => p.id === reviewId);
  const mayManage = w.organization.isFictional && canManageVisits(w.role);
  const candidates = w.appointments.filter((a) =>
    isCheckIn
      ? ["scheduled", "confirmed", "checked_in", "waiting", "in_consultation"].includes(a.status)
      : ["checked_in", "waiting", "in_consultation", "completed"].includes(a.status) &&
        !!a.queueToken,
  );
  const visits = filterPortalAppointments(
    candidates,
    {
      ...defaultAppointmentFilters,
      query,
      practitionerId,
      dateFilter: day ? "date" : "all",
      date: day,
      sort: "earliest",
    },
    timezone,
    w.role,
    now,
  );
  if (!isCheckIn && day)
    visits.sort(
      (a, b) =>
        queueRank(a) - queueRank(b) ||
        Date.parse(a.startsAt) - Date.parse(b.startsAt) ||
        a.id.localeCompare(b.id),
    );
  const pageCount = Math.max(1, Math.ceil(visits.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * PAGE_SIZE;
  const pageVisits = visits.slice(offset, offset + PAGE_SIZE);

  async function perform() {
    if (!pending || busy || !mayManage) return;
    const visit = w.appointments.find((a) => a.id === pending.id);
    setPending(null);
    if (
      !visit ||
      visit.status !== pending.status ||
      visit.startsAt !== pending.startsAt ||
      visit.queueToken !== pending.queueToken
    ) {
      setError(
        visit?.status === "in_consultation"
          ? "Consultation already started. No queue change is needed."
          : "Visit details changed. Check the latest status before retrying.",
      );
      return;
    }
    if (isCheckIn ? checkInBlockReason(w, visit) : !canMarkWaiting(w, visit)) {
      setError("This appointment cannot be updated now. Refresh records and check its status.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const request = { data: { organizationId: w.organization.id, appointmentId: visit.id } };
      if (isCheckIn) {
        const result = await checkInPortalAppointment(request);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success("Patient checked in", { description: "Queue token " + result.queueToken });
      } else {
        const result = await markPortalAppointmentWaiting(request);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success("Patient marked waiting", { description: visit.queueToken ?? undefined });
      }
      refresh();
    } catch {
      setError("The update could not be confirmed. Refresh records before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <SectionCard
        title={isCheckIn ? "Find arrivals" : "Find queue visits"}
        description={"Clinic date · " + timezone}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="text-sm font-medium">
            Search
            <div className="relative mt-1">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                aria-label="Search visits"
                className={field + " pl-9 font-normal"}
                placeholder="Patient, ID, doctor or token"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </label>
          <label className="text-sm font-medium">
            Visit date
            <input
              aria-label="Visit date"
              className={field + " mt-1 font-normal"}
              type="date"
              value={day}
              onChange={(e) => {
                setDayOverride(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="text-sm font-medium">
            Practitioner
            <select
              className={field + " mt-1 font-normal"}
              value={practitionerId}
              onChange={(e) => {
                setPractitionerId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All practitioners</option>
              {w.practitioners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant={day === today ? "default" : "outline"}
            size="sm"
            aria-pressed={day === today}
            onClick={() => {
              setDayOverride(null);
              setPage(1);
            }}
          >
            <CalendarDays aria-hidden="true" /> Today
          </Button>
          <Button
            variant={!day ? "default" : "outline"}
            size="sm"
            aria-pressed={!day}
            onClick={() => {
              setDayOverride("");
              setPage(1);
            }}
          >
            All dates
          </Button>
          <p className="text-xs text-muted-foreground">{visits.length} matching loaded visits</p>
        </div>
        <div
          className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground"
          aria-label="Matching visit counts"
        >
          {["checked_in", "waiting", "in_consultation"].map((status) => (
            <span key={status} className="rounded-md bg-muted px-3 py-2">
              {status === "checked_in"
                ? "Checked in"
                : status === "waiting"
                  ? "Waiting"
                  : "In consultation"}{" "}
              · {visits.filter((v) => v.status === status).length}
            </span>
          ))}
        </div>
        {day !== today && (
          <p className="mt-3 text-sm text-muted-foreground">
            Previewing other dates. Visit actions are only available for today's appointments.
          </p>
        )}
        {!w.clinic && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            Clinic settings are missing. Visit actions are unavailable.
          </p>
        )}
        {((w.appointmentsTotal ?? 0) > w.appointments.length ||
          (w.patientsTotal ?? 0) > w.patients.length) && (
          <p role="alert" className="mt-2 text-xs text-warning">
            Only a limited set of records is loaded. Results may be incomplete.
          </p>
        )}
      </SectionCard>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <SectionCard title={isCheckIn ? "Arrivals and active visits" : "Queue tokens"}>
        {!visits.length ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            {isCheckIn
              ? "No matching arrivals. Select another visit date or All dates to find a future appointment."
              : "No matching queue tokens. Tokens appear here after check-in."}
          </p>
        ) : (
          <ul
            aria-label={isCheckIn ? "Matching arrivals" : "Matching queue visits"}
            className="space-y-3"
          >
            {pageVisits.map((a) => {
              const patient = findVisitPatient(w, a);
              const arriving = ["scheduled", "confirmed"].includes(a.status);
              const block = checkInBlockReason(w, a, now);
              return (
                <li key={a.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium break-words">{a.patientName}</p>
                      <p className="text-xs text-muted-foreground break-words">
                        {a.patientRecordNumber || "Patient ID unavailable"}
                      </p>
                      <p className="mt-2 text-sm">
                        {a.type} · {a.practitionerName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(a.startsAt).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: timezone,
                        })}{" "}
                        · {a.location}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <StatusBadge status={appointmentStatusLabel(a.status)} />
                      {a.queueToken && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 font-mono text-base font-semibold text-accent-foreground">
                          <Ticket aria-hidden="true" className="size-4" /> {a.queueToken}
                        </span>
                      )}
                    </div>
                  </div>
                  {isCheckIn && arriving && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                      <StatusBadge
                        status={
                          patient?.registration === "Complete"
                            ? "Registration complete"
                            : "Registration required"
                        }
                        tone={patient?.registration === "Complete" ? "success" : "warning"}
                      />
                      {mayManage && patient && patient.registration !== "Complete" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setReviewId(patient.id)}
                        >
                          <ClipboardCheck aria-hidden="true" /> Review registration
                        </Button>
                      )}
                      {mayManage && (
                        <Button size="sm" disabled={busy || !!block} onClick={() => setPending(a)}>
                          <UserRoundCheck aria-hidden="true" /> Check in and issue token
                        </Button>
                      )}
                      {block && <p className="w-full text-xs text-muted-foreground">{block}</p>}
                    </div>
                  )}
                  {!isCheckIn && mayManage && a.status === "checked_in" && (
                    <div className="mt-3 border-t pt-3">
                      <Button
                        size="sm"
                        disabled={busy || !canMarkWaiting(w, a, now)}
                        onClick={() => setPending(a)}
                      >
                        Mark waiting
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {pageCount > 1 && (
          <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
            <span className="text-xs text-muted-foreground">
              Page {currentPage} of {pageCount}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage >= pageCount}
                onClick={() => setPage(currentPage + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </SectionCard>
      {reviewPatient && mayManage && (
        <PortalRegistrationReview
          workspace={w}
          patient={reviewPatient}
          refresh={refresh}
          onClose={() => setReviewId(null)}
        />
      )}
      <ConfirmDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={isCheckIn ? "Check in patient?" : "Mark patient waiting?"}
        description={
          pending
            ? pending.patientName +
              " · " +
              pending.practitionerName +
              (isCheckIn
                ? ". Confirm that the patient has arrived. A queue token will be assigned by the database."
                : ". The existing token will be retained.")
            : ""
        }
        confirmLabel={isCheckIn ? "Check in" : "Mark waiting"}
        cancelLabel="Cancel"
        onConfirm={() => void perform()}
      />
    </div>
  );
}
