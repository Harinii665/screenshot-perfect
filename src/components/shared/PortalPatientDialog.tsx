import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BookingForm } from "@/components/shared/PortalBookingForm";
import { RegistrationForm } from "@/components/shared/PortalRegistrationForm";
import { canBook } from "@/lib/portal-appointments";
import { canRegisterPatient } from "@/lib/portal-registration";
import type { PortalWorkspace } from "@/lib/portal-types";

type Patient = PortalWorkspace["patients"][number];

export function PortalPatientDialog({
  workspace: w,
  initialMode,
  initialPatientId,
  fixedType,
  plan,
  onClose,
  refresh,
  onBooked,
  onPatientRegistered,
}: {
  workspace: PortalWorkspace;
  initialMode: "booking" | "registration";
  initialPatientId?: string | undefined;
  plan?: import("@/lib/continuity").Plan | undefined;
  fixedType?: string | undefined;
  onClose: () => void;
  refresh: () => void;
  onBooked?: (appointmentId: string) => void;
  onPatientRegistered?: (patient: Patient) => void;
}) {
  const [mode, setMode] = useState(initialMode);
  const [registered, setRegistered] = useState<Patient>();
  const [busy, setBusy] = useState(false);
  const mayRegister = !fixedType && w.organization.isFictional && canRegisterPatient(w.role);
  const mayBook =
    canBook(w.role) && !!w.clinic && w.practitioners.some((p) => p.isActive && p.isBookable);
  const fixedPatient =
    registered ??
    (w.role !== "patient" ? w.patients.find((p) => p.id === initialPatientId) : undefined);
  const bookingWorkspace = registered
    ? { ...w, patients: [...w.patients.filter((p) => p.id !== registered.id), registered] }
    : w;
  function close() {
    if (busy) return;
    onClose();
    if (registered) refresh();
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
        onEscapeKeyDown={(event) => {
          if (
            busy ||
            (event.target instanceof HTMLElement &&
              event.target.getAttribute("role") === "combobox")
          )
            event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {mode === "registration"
              ? "Register a new patient"
              : fixedType
                ? "Book a follow-up appointment"
                : "Book an appointment"}
          </DialogTitle>
          <DialogDescription>
            {mode === "registration"
              ? "Create a fictional record for " +
                (w.clinic?.name ?? w.organization.name) +
                ". A patient ID is assigned automatically. A portal account is optional."
              : "Fictional booking at " +
                (w.clinic?.name ?? w.organization.name) +
                ". The selected time is checked against the live database before it is reserved."}
          </DialogDescription>
        </DialogHeader>
        {mode === "registration" && mayRegister ? (
          <>
            {initialMode === "booking" && (
              <Button
                variant="ghost"
                type="button"
                disabled={busy}
                onClick={() => setMode("booking")}
              >
                Back to booking
              </Button>
            )}
            <RegistrationForm
              workspace={w}
              busy={busy}
              onBusy={setBusy}
              canContinue={mayBook}
              bookingFirst={initialMode === "booking"}
              onSaved={(patient, continueToBooking) => {
                onPatientRegistered?.(patient);
                toast.success("Patient registered", {
                  description: patient.recordNumber + " · Registration pending review",
                });
                if (continueToBooking) {
                  setRegistered(patient);
                  setMode("booking");
                } else {
                  onClose();
                  refresh();
                }
              }}
            />
          </>
        ) : mode === "booking" && mayBook ? (
          <>
            {registered && (
              <p role="status" className="rounded-md border bg-muted p-3 text-sm">
                Patient registered successfully. Choose the appointment details below. The patient
                record remains saved even if you close this booking.
              </p>
            )}
            <BookingForm
              workspace={bookingWorkspace}
              fixedPatient={fixedPatient}
              fixedType={fixedType}
              plan={plan}
              onRegister={mayRegister && !fixedPatient ? () => setMode("registration") : undefined}
              onBusy={setBusy}
              onSaved={(appointmentId) => {
                onBooked?.(appointmentId);
                toast.success("Appointment booked");
                onClose();
                refresh();
              }}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This action is not available.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
