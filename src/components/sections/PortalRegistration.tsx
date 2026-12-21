import { useState } from "react";
import { CalendarPlus, Search, UserRoundPlus, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalRegistrationReview } from "@/components/shared/PortalRegistrationReview";
import { PortalPatientDialog } from "@/components/shared/PortalPatientDialog";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { canRegisterPatient, searchPatients } from "@/lib/portal-registration";
import { canBook } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";

export function PortalRegistration({
  workspace: w,
  refresh,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
}) {
  // Keep patient names and contacts out of URLs, referrer headers and browser history.
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{
    mode: "registration" | "booking";
    patientId?: string;
  } | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const reviewPatient = w.patients.find((p) => p.id === reviewId);
  const patients = searchPatients(w.patients, query);
  const mayRegister = w.organization.isFictional && canRegisterPatient(w.role);
  const mayBook =
    canBook(w.role) &&
    w.role !== "patient" &&
    !!w.clinic &&
    w.practitioners.some((p) => p.isActive && p.isBookable);
  return (
    <div className="space-y-3">
      <SectionCard
        title="Patient directory"
        description="Find an existing patient before creating a new record."
      >
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <Search
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              aria-label="Search patients"
              className={field + " pl-9"}
              placeholder="Name, patient ID or contact"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {mayRegister && (
            <Button onClick={() => setDialog({ mode: "registration" })}>
              <UserRoundPlus aria-hidden="true" /> Register patient
            </Button>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {patients.length} of {w.patients.length} loaded records
        </p>
        {patients.length ? (
          <ul aria-label="Matching patient records" className="divide-y text-sm">
            {patients.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-medium break-words">{p.name}</p>
                  <p className="text-xs text-muted-foreground break-words">
                    {p.recordNumber}
                    {p.birthDate ? " · DOB " + p.birthDate : ""}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {p.hasAccount ? "Portal account linked" : "No portal account linked"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={p.registration} />
                  {mayRegister && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={
                        (p.registration === "Complete"
                          ? "Update phone number for "
                          : "Review registration for ") +
                        p.name +
                        " · " +
                        p.recordNumber
                      }
                      onClick={() => setReviewId(p.id)}
                    >
                      <ClipboardCheck aria-hidden="true" />{" "}
                      {p.registration === "Complete"
                        ? "Update phone number"
                        : "Review registration"}
                    </Button>
                  )}
                  {mayBook && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={"Book appointment for " + p.name + " · " + p.recordNumber}
                      onClick={() => setDialog({ mode: "booking", patientId: p.id })}
                    >
                      <CalendarPlus aria-hidden="true" /> Book appointment
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            No matching patient records.
          </p>
        )}
      </SectionCard>
      {reviewPatient && mayRegister && (
        <PortalRegistrationReview
          workspace={w}
          patient={reviewPatient}
          onClose={() => setReviewId(null)}
          refresh={refresh}
        />
      )}
      {dialog && (
        <PortalPatientDialog
          workspace={w}
          initialMode={dialog.mode}
          initialPatientId={dialog.patientId}
          onClose={() => setDialog(null)}
          refresh={refresh}
        />
      )}
    </div>
  );
}
