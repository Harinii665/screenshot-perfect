import { useState } from "react";
import { CalendarDays, Search, Stethoscope, CheckCircle2, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { clinicDate } from "@/lib/portal-appointments";
import {
  appointmentStatusLabel,
  defaultAppointmentFilters,
  filterPortalAppointments,
} from "@/lib/portal-appointment-search";
import {
  consultationBlockReason,
  ownsPortalConsultation,
  type ConsultationChange,
} from "@/lib/portal-consultation";
import { changePortalConsultation } from "@/lib/portal.functions";
import { queueRank, type PortalVisit } from "@/lib/portal-visit";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const PAGE_SIZE = 20;

export function PortalConsultations({
  workspace: w,
  refresh,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
}) {
  const timezone = w.clinic?.timezone ?? "UTC";
  const now = new Date();
  const today = clinicDate(now, timezone);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const date = dateOverride ?? today;
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<{ visit: PortalVisit; status: ConsultationChange } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<
    "active" | "ready" | "in_consultation" | "completed" | "all"
  >("active");
  const ownRows = w.appointments.filter(
    (a) =>
      ownsPortalConsultation(w, a) &&
      ["checked_in", "waiting", "in_consultation", "completed"].includes(a.status),
  );
  const candidates = ownRows.filter((a) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "active") return a.status !== "completed";
    if (statusFilter === "ready") return ["checked_in", "waiting"].includes(a.status);
    return a.status === statusFilter;
  });
  const matches = filterPortalAppointments(
    candidates,
    {
      ...defaultAppointmentFilters,
      query,
      dateFilter: date ? "date" : "all",
      date,
      sort: "earliest",
    },
    timezone,
    w.role,
    now,
  );
  const statusRank = (a: PortalVisit) =>
    a.status === "in_consultation" ? 0 : a.status === "completed" ? 2 : 1;
  matches.sort(
    (a, b) =>
      statusRank(a) - statusRank(b) ||
      (date ? queueRank(a) - queueRank(b) : 0) ||
      Date.parse(a.startsAt) - Date.parse(b.startsAt) ||
      a.id.localeCompare(b.id),
  );

  const hasLinkedDoctor =
    w.role === "doctor" && w.organization.isFictional && !!w.ownPractitionerIds?.length;
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const displayed = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const earlierActive = ownRows.filter(
    (a) => a.status === "in_consultation" && clinicDate(new Date(a.startsAt), timezone) < today,
  ).length;
  async function perform() {
    if (!pending || busy) return;
    const { visit, status } = pending;
    setPending(null);
    const reason = consultationBlockReason(w, visit, status);
    if (reason) {
      setError(reason);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await changePortalConsultation({
        data: {
          organizationId: w.organization.id,
          appointmentId: visit.id,
          status,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(status === "completed" ? "Consultation completed" : "Consultation started", {
        description: visit.patientName,
      });
      refresh();
    } catch {
      setError("The consultation update could not be confirmed. Refresh records before retrying.");
    } finally {
      setBusy(false);
    }
  }
  if (!hasLinkedDoctor)
    return (
      <SectionCard title="Clinical account">
        <p role="alert" className="text-sm text-muted-foreground">
          No active practitioner is linked to this account in this organisation. Ask your
          administrator to review the practitioner invitation.
        </p>
      </SectionCard>
    );
  return (
    <div className="space-y-4">
      <SectionCard title="Find assigned consultations" description={"Clinic date · " + timezone}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="text-sm font-medium">
            Search
            <div className="relative mt-1">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                aria-label="Search consultations"
                className={field + " pl-9 font-normal"}
                placeholder="Patient, patient ID or token"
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
              type="date"
              aria-label="Consultation date"
              value={date}
              className={field + " mt-1 font-normal"}
              onChange={(e) => {
                setDateOverride(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="text-sm font-medium">
            Status
            <select
              aria-label="Consultation status"
              value={statusFilter}
              className={field + " mt-1 font-normal"}
              onChange={(e) => {
                setStatusFilter(e.target.value as typeof statusFilter);
                setPage(1);
              }}
            >
              <option value="active">Active visits</option>
              <option value="ready">Checked in / waiting</option>
              <option value="in_consultation">In consultation</option>
              <option value="completed">Completed</option>
              <option value="all">All consultation statuses</option>
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={date === today ? "default" : "outline"}
            aria-pressed={date === today}
            onClick={() => {
              setDateOverride(null);
              setPage(1);
            }}
          >
            <CalendarDays aria-hidden="true" /> Today
          </Button>
          <Button
            size="sm"
            variant={!date ? "default" : "outline"}
            aria-pressed={!date}
            onClick={() => {
              setDateOverride("");
              setPage(1);
            }}
          >
            All dates
          </Button>
          <span className="text-xs text-muted-foreground">
            {matches.length} matching loaded visits
          </span>
        </div>
        {!!earlierActive && date === today && (
          <p className="mt-3 text-sm text-muted-foreground">
            {earlierActive} previously started{" "}
            {earlierActive === 1 ? "visit remains" : "visits remain"} in consultation. Choose All
            dates to review.
          </p>
        )}
        {(w.appointmentsTotal ?? 0) > w.appointments.length && (
          <p role="alert" className="mt-3 text-xs text-warning">
            Only a limited set of authorised records is loaded. Results may be incomplete.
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
      <SectionCard
        title="Assigned consultations"
        description="The receptionist checks the patient in before a new consultation begins."
      >
        {!matches.length ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            No matching consultations. New arrivals appear here after check-in. Use Schedule for
            future appointments.
          </p>
        ) : (
          <ul aria-label="Matching consultations" className="space-y-3">
            {displayed.map((visit) => {
              const action = visit.status === "in_consultation" ? "completed" : "in_consultation";
              const reason =
                visit.status === "completed"
                  ? null
                  : consultationBlockReason(w, visit, action, now);
              return (
                <li key={visit.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{visit.patientName}</p>
                      <p className="break-words text-xs text-muted-foreground">
                        {visit.patientRecordNumber || "Patient ID unavailable"}
                      </p>
                      <p className="mt-2 text-sm">
                        {visit.type} · {visit.practitionerName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(visit.startsAt).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: timezone,
                        })}{" "}
                        · {visit.location}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <StatusBadge status={appointmentStatusLabel(visit.status)} />
                      {visit.queueToken && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 font-mono font-semibold text-accent-foreground">
                          <Ticket className="size-4" aria-hidden="true" /> {visit.queueToken}
                        </span>
                      )}
                    </div>
                  </div>
                  {visit.status !== "completed" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                      <Button
                        size="sm"
                        disabled={!!reason || busy}
                        onClick={() => setPending({ visit, status: action })}
                      >
                        {action === "completed" ? (
                          <CheckCircle2 aria-hidden="true" />
                        ) : (
                          <Stethoscope aria-hidden="true" />
                        )}
                        {action === "completed" ? "Complete consultation" : "Start consultation"}
                      </Button>
                      {reason && <p className="w-full text-xs text-muted-foreground">{reason}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {pageCount > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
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
      <ConfirmDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={pending?.status === "completed" ? "Complete consultation?" : "Start consultation?"}
        description={
          pending
            ? pending.visit.patientName +
              " · " +
              pending.visit.type +
              (pending.status === "completed"
                ? ". Confirm only when this fictional consultation has finished. This updates visit status, not clinical notes or prescriptions." +
                  (clinicDate(new Date(pending.visit.startsAt), timezone) < today
                    ? " This visit started on an earlier date."
                    : "")
                : ". Confirm the patient is ready to be seen.")
            : ""
        }
        confirmLabel={
          pending?.status === "completed" ? "Complete consultation" : "Start consultation"
        }
        cancelLabel="Cancel"
        onConfirm={() => void perform()}
      />
    </div>
  );
}
