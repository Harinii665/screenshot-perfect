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
import { updatePortalPatientPhone, verifyPortalPatient } from "@/lib/portal.functions";
import { normalizePatientPhone, phoneValidationMessage } from "@/lib/portal-registration";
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
  const [savedPhone, setSavedPhone] = useState(patient.phone ?? "");
  const [phoneDraft, setPhoneDraft] = useState(patient.phone ?? "");
  const [editingPhone, setEditingPhone] = useState(
    patient.registration === "Complete" || (!patient.phone?.trim() && !patient.email?.trim()),
  );
  const [phoneChanged, setPhoneChanged] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);
  const mayVerify = w.organization.isFictional && canManageVisits(w.role);
  const complete = patient.registration === "Complete";
  const identityMissing =
    !patient.name.trim() || !patient.recordNumber.trim() || !patient.birthDate;
  const missingContact = !savedPhone.trim() && !patient.email?.trim();
  const working = busy || savingPhone;
  function close() {
    if (working) return;
    onClose();
    if (phoneChanged) refresh();
  }
  function startPhoneEdit() {
    setPhoneDraft(savedPhone);
    setEditingPhone(true);
    setAcknowledged(false);
    setError("");
  }
  async function savePhone() {
    const phone = normalizePatientPhone(phoneDraft);
    if (working || !mayVerify || !editingPhone || !phone) return;
    setSavingPhone(true);
    setError("");
    try {
      const result = await updatePortalPatientPhone({
        data: { organizationId: w.organization.id, patientId: patient.id, phone },
      });
      if (!result.ok || result.phone !== phone) {
        setError(
          result.ok
            ? "Phone update could not be confirmed. Refresh records and retry."
            : result.error,
        );
        return;
      }
      setSavedPhone(result.phone);
      setPhoneDraft(result.phone);
      setEditingPhone(false);
      setPhoneChanged(true);
      setAcknowledged(false);
      toast.success("Phone number saved");
    } catch {
      setError("Phone number could not be saved. Refresh records and retry.");
    } finally {
      setSavingPhone(false);
    }
  }

  async function verify() {
    if (
      working ||
      !mayVerify ||
      complete ||
      !acknowledged ||
      identityMissing ||
      missingContact ||
      editingPhone
    )
      return;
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
        if (!open) close();
      }}
    >
      <DialogContent
        className="max-h-[90svh] overflow-y-auto"
        onEscapeKeyDown={(e) => {
          if (working) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (working) e.preventDefault();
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
            ["Phone", savedPhone],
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
            No contact details are saved. Add a phone number to this existing record before
            verifying registration.
          </p>
        )}
        {mayVerify && (
          <div className="space-y-2 rounded-md border p-3">
            {editingPhone ? (
              <>
                <label className="block space-y-1 text-sm font-medium">
                  Phone number
                  <input
                    type="tel"
                    autoComplete="tel"
                    maxLength={40}
                    className="w-full rounded-md border bg-background p-2.5 text-sm"
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    disabled={working}
                    aria-describedby="review-phone-hint"
                  />
                </label>
                <p id="review-phone-hint" className="text-xs text-muted-foreground">
                  {phoneValidationMessage} Use fictional test contacts only in this private
                  workspace.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={working || !normalizePatientPhone(phoneDraft)}
                    onClick={() => void savePhone()}
                  >
                    {savingPhone ? "Saving…" : "Save phone number"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={working}
                    onClick={() => {
                      setEditingPhone(false);
                      setPhoneDraft(savedPhone);
                      setError("");
                    }}
                  >
                    Cancel edit
                  </Button>
                </div>
              </>
            ) : (
              <Button size="sm" variant="outline" disabled={working} onClick={startPhoneEdit}>
                {savedPhone.trim() ? "Edit phone number" : "Add phone number"}
              </Button>
            )}
            {phoneChanged && !editingPhone && (
              <p role="status" className="text-xs text-muted-foreground">
                Phone saved to this patient record.{" "}
                {!complete && "Review the details and verify registration."}
              </p>
            )}
          </div>
        )}
        {mayVerify && !complete && (
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={acknowledged}
              disabled={working || identityMissing || missingContact || editingPhone}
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
          <Button variant="outline" disabled={working} onClick={close}>
            {complete ? "Done" : "Cancel"}
          </Button>
          {mayVerify && !complete && (
            <Button
              disabled={
                working || identityMissing || missingContact || editingPhone || !acknowledged
              }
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
