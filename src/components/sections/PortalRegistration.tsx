import { useState, type FormEvent } from "react";
import { Search, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { registerPortalPatient } from "@/lib/portal.functions";
import {
  canRegisterPatient,
  patientGenders,
  patientRegistrationSchema,
  searchPatients,
  type PatientRegistration,
} from "@/lib/portal-registration";
import { clinicDate } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const label = "block space-y-1 text-sm font-medium";

export function PortalRegistration({
  workspace: w,
  refresh,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
}) {
  // Keep patient names and contacts out of URLs, referrer headers and browser history.
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const patients = searchPatients(w.patients, query);
  const mayRegister = w.organization.isFictional && canRegisterPatient(w.role);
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
            <Button onClick={() => setOpen(true)}>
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
                <StatusBadge status={p.registration} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            No matching patient records.
          </p>
        )}
      </SectionCard>
      {mayRegister && (
        <Dialog
          open={open}
          onOpenChange={(value) => {
            if (!busy) setOpen(value);
          }}
        >
          <DialogContent className="max-h-[90svh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Register a new patient</DialogTitle>
              <DialogDescription>
                Create a fictional record for {w.clinic?.name ?? w.organization.name}. A patient ID
                is assigned automatically. A portal account is optional.
              </DialogDescription>
            </DialogHeader>
            {open && (
              <RegistrationForm
                workspace={w}
                busy={busy}
                onBusy={setBusy}
                onSaved={(recordNumber) => {
                  setOpen(false);
                  toast.success("Patient registered", {
                    description: recordNumber + " · Registration pending review",
                  });
                  refresh();
                }}
              />
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export function RegistrationForm({
  workspace: w,
  busy,
  onBusy,
  onSaved,
}: {
  workspace: PortalWorkspace;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onSaved: (recordNumber: string) => void;
}) {
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<PatientRegistration["gender"]>();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const today = clinicDate(new Date(), w.clinic?.timezone ?? "UTC");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !canRegisterPatient(w.role) || !w.organization.isFictional) return;
    setError("");
    const data = patientRegistrationSchema.safeParse({
      organizationId: w.organization.id,
      name,
      birthDate,
      gender,
      phone,
      email,
    });
    if (!data.success || !today || birthDate > today) {
      setError("Enter a valid name and birth date, and check any contact details.");
      return;
    }
    onBusy(true);
    try {
      const result = await registerPortalPatient({ data: data.data });
      if (result.ok) onSaved(result.recordNumber);
      else setError(result.error);
    } catch {
      setError("Patient could not be registered. Refresh the directory before trying again.");
    } finally {
      onBusy(false);
    }
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <fieldset disabled={busy} className="space-y-4">
        <label className={label}>
          Full name
          <input
            className={field}
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={label}>
          Date of birth
          <input
            className={field}
            type="date"
            required
            min="1900-01-01"
            max={today}
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
          />
        </label>
        <label className={label}>
          Gender (optional)
          <select
            className={field}
            value={gender ?? ""}
            onChange={(e) =>
              setGender((e.target.value || undefined) as PatientRegistration["gender"])
            }
          >
            <option value="">Not provided</option>
            {patientGenders.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Phone (optional)
          <input
            className={field}
            type="tel"
            maxLength={40}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <label className={label}>
          Email (optional)
          <input
            className={field}
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      </fieldset>
      <p className="text-xs text-muted-foreground">
        New records are saved as Pending. Registration review is not yet connected.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button className="w-full" type="submit" disabled={busy || !name.trim() || !birthDate}>
        {busy ? "Registering…" : "Save patient"}
      </Button>
    </form>
  );
}
