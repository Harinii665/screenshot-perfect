import { useState } from "react";
import { Search, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { appointmentStatusLabel } from "@/lib/portal-appointment-search";
import { ownsPortalConsultation } from "@/lib/portal-consultation";
import type { PortalWorkspace } from "@/lib/portal-types";

const pageSize = 15;
const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const formatDate = (date: string, timezone: string) => {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(new Date(date));
  } catch {
    return "Date unavailable";
  }
};

export function PortalVisitHistory({ workspace: w }: { workspace: PortalWorkspace }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("completed");
  const [directoryPage, setDirectoryPage] = useState(1);
  const [visitPage, setVisitPage] = useState(1);
  if (!w.organization.isFictional || !["doctor", "patient"].includes(w.role)) return null;
  const doctor = w.role === "doctor";
  const patientIds = new Set(w.patients.map((p) => p.id));
  const scopedVisits = w.appointments.filter(
    (a) =>
      !!a.patientId && patientIds.has(a.patientId) && (!doctor || ownsPortalConsultation(w, a)),
  );
  const assignedIds = new Set(scopedVisits.map((a) => a.patientId));
  const allPatients = w.patients.filter((p) => !doctor || assignedIds.has(p.id));
  const patients = allPatients.filter((p) =>
    (p.name + " " + p.recordNumber).toLowerCase().includes(search.trim().toLowerCase()),
  );
  const active =
    allPatients.find((p) => p.id === selected) ??
    (!doctor && allPatients.length === 1 ? allPatients[0] : undefined);
  const matchingVisits = scopedVisits
    .filter((a) => active && a.patientId === active.id && (status === "all" || a.status === status))
    .sort(
      (a, b) =>
        (Date.parse(b.startsAt) || 0) - (Date.parse(a.startsAt) || 0) || a.id.localeCompare(b.id),
    );
  const dp = Math.min(directoryPage, Math.max(1, Math.ceil(patients.length / pageSize)));
  const vp = Math.min(visitPage, Math.max(1, Math.ceil(matchingVisits.length / pageSize)));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(230px,1fr)_minmax(0,2fr)]">
      <SectionCard
        title={doctor ? "Assigned patients" : "Your linked patient records"}
        description={
          doctor
            ? "Select a patient to see their visits assigned to you."
            : "Select a linked record to review your visits."
        }
      >
        {doctor && (
          <label className="block text-sm font-medium">
            Find patient
            <div className="relative mt-1">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                className={field + " pl-9 font-normal"}
                placeholder="Name or patient ID"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setDirectoryPage(1);
                }}
              />
            </div>
          </label>
        )}
        <div className="mt-3 space-y-2">
          {patients.slice((dp - 1) * pageSize, dp * pageSize).map((p) => (
            <button
              type="button"
              key={p.id}
              aria-pressed={active?.id === p.id}
              onClick={() => {
                setSelected(p.id);
                setVisitPage(1);
              }}
              className={
                "w-full rounded-lg border p-3 text-left text-sm transition-colors " +
                (active?.id === p.id ? "border-primary bg-primary/10" : "hover:bg-muted")
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-medium">{p.name}</span>
                <StatusBadge status={p.registration} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{p.recordNumber}</p>
            </button>
          ))}
          {!patients.length && (
            <p className="text-sm text-muted-foreground">
              No matching authorised patient records among loaded visits.
            </p>
          )}
        </div>
        {patients.length > pageSize && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={dp === 1}
              onClick={() => setDirectoryPage(dp - 1)}
            >
              Previous
            </Button>
            <span className="text-xs text-muted-foreground">
              {dp} / {Math.ceil(patients.length / pageSize)}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={dp * pageSize >= patients.length}
              onClick={() => setDirectoryPage(dp + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </SectionCard>
      <SectionCard
        title="Visit history"
        description={
          active
            ? active.name + " · " + active.recordNumber
            : "Choose a patient record to view saved appointments."
        }
      >
        {active ? (
          <>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <label className="text-sm font-medium">
                Visit status
                <select
                  className={field + " mt-1"}
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setVisitPage(1);
                  }}
                >
                  <option value="completed">Completed visits</option>
                  <option value="all">All visits</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="no_show">No show</option>
                </select>
              </label>
              <span className="text-xs text-muted-foreground">
                {matchingVisits.length} matching loaded visits
              </span>
            </div>
            <div className="space-y-2">
              {matchingVisits.slice((vp - 1) * pageSize, vp * pageSize).map((a) => (
                <article key={a.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{a.type}</p>
                    <StatusBadge status={appointmentStatusLabel(a.status)} />
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {a.practitionerName}
                    {a.departmentName ? " · " + a.departmentName : ""}
                  </p>
                  <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
                    {formatDate(a.startsAt, w.clinic?.timezone ?? "UTC")} ·{" "}
                    {a.location || "Location not assigned"}
                  </p>
                </article>
              ))}
            </div>
            {!matchingVisits.length && (
              <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                No matching visits in the loaded records.
              </p>
            )}
            {matchingVisits.length > pageSize && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={vp === 1}
                  onClick={() => setVisitPage(vp - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  {vp} / {Math.ceil(matchingVisits.length / pageSize)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={vp * pageSize >= matchingVisits.length}
                  onClick={() => setVisitPage(vp + 1)}
                >
                  Next
                </Button>
              </div>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              {doctor
                ? "For your private consultation notes, open Documentation."
                : "Doctor-published summaries and follow-up instructions appear below."}
            </p>
          </>
        ) : (
          <p className="rounded-lg border border-dashed p-7 text-center text-sm text-muted-foreground">
            Select an authorised patient record.
          </p>
        )}
        {typeof w.appointmentsTotal === "number" && w.appointmentsTotal > w.appointments.length && (
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            Only {w.appointments.length} of {w.appointmentsTotal} authorised organisation
            appointments were loaded.
          </p>
        )}
      </SectionCard>
    </div>
  );
}
