import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { verifyPortalPatient } from "@/lib/portal.functions";
import { canManageVisits, type PortalPatient } from "@/lib/portal-visit";
import type { PortalWorkspace } from "@/lib/portal-types";

export function PortalRegistrationReview({
  workspace: w,
  patient,
  onClose,
  refresh,
}: {
  workspace: PortalWorkspace;
  patient: PortalPatient;
  onClose: () => void;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const mayVerify = w.organization.isFictional && canManageVisits(w.role);
  const complete = patient.registration === "Complete";
  const identityMissing =
    !patient.name.trim() || !patient.recordNumber.trim() || !patient.birthDate;
  const missingContact = !patient.phone?.trim() && !patient.email?.trim();

  async function verify() {
    if (busy || !mayVerify || complete || !acknowledged || identityMissing) return;
    setBusy(true);
    setError("");
    try {
      const result = await verifyPortalPatient({
        data: { organizationId: w.organization.id, patientId: patient.id },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Registration verified", {
        description: patient.name + " · " + patient.recordNumber,
      });
      onClose();
      refresh();
    } catch {
      setError(
        "Registration verification could not be confirmed. Refresh records before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90svh] overflow-y-auto"
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Review registration</DialogTitle>
          <DialogDescription>
            Review the existing record. No new patient or appointment is created.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">{patient.name}</p>
          <StatusBadge status={patient.registration} />
        </div>
        <dl className="grid grid-cols-1 gap-3 rounded-lg border p-3 text-sm sm:grid-cols-2">
          {[
            ["Patient ID", patient.recordNumber],
            ["Date of birth", patient.birthDate],
            ["Phone", patient.phone],
            ["Email", patient.email],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-words">{value || "Not provided"}</dd>
            </div>
          ))}
        </dl>
        {identityMissing && !complete && (
          <p role="alert" className="text-sm text-destructive">
            Required identity information is missing. Verify the saved record before continuing.
          </p>
        )}
        {missingContact && !complete && (
          <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm">
            No contact details are saved. The current database requires a phone or email for
            verification. Do not enter invented contact details; if verification is refused, the
            registration policy needs correction.
          </p>
        )}
        {mayVerify && !complete && (
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={acknowledged}
              disabled={busy || identityMissing}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            I reviewed the patient's saved identity details and confirm they are correct.
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {complete ? "Close" : "Cancel"}
          </Button>
          {mayVerify && !complete && (
            <Button
              disabled={busy || identityMissing || !acknowledged}
              onClick={() => void verify()}
            >
              {busy ? "Verifying…" : "Verify registration"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
