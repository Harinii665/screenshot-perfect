import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { registerPortalPatient } from "@/lib/portal.functions";
import {
  canRegisterPatient,
  patientGenders,
  patientRegistrationSchema,
  type PatientRegistration,
} from "@/lib/portal-registration";
import { clinicDate } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const label = "block space-y-1 text-sm font-medium";

export function RegistrationForm({
  workspace: w,
  busy,
  onBusy,
  onSaved,
  canContinue,
  bookingFirst,
}: {
  workspace: PortalWorkspace;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onSaved: (patient: PortalWorkspace["patients"][number], continueToBooking: boolean) => void;
  canContinue: boolean;
  bookingFirst: boolean;
}) {
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<PatientRegistration["gender"]>();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const intent = useRef<"save" | "book" | null>(null);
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
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = submitter?.value || intent.current || (bookingFirst ? "book" : "save");
    intent.current = null;
    const continueToBooking = canContinue && action === "book";
    onBusy(true);
    try {
      const result = await registerPortalPatient({ data: data.data });
      if (result.ok)
        onSaved(
          {
            id: result.patientId,
            recordNumber: result.recordNumber,
            name: data.data.name,
            birthDate: data.data.birthDate,
            phone: data.data.phone || null,
            email: data.data.email || null,
            registration: "Pending",
            hasAccount: false,
          },
          continueToBooking,
        );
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
        New records are saved as Pending. Staff can review the saved registration before check-in.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canContinue && bookingFirst && (
          <Button
            className="flex-1"
            type="submit"
            value="book"
            onClick={() => {
              intent.current = "book";
            }}
            disabled={busy || !name.trim() || !birthDate}
          >
            {busy ? "Registering…" : "Save and book appointment"}
          </Button>
        )}
        <Button
          className="flex-1"
          variant={canContinue && bookingFirst ? "outline" : "default"}
          value="save"
          onClick={() => {
            intent.current = "save";
          }}
          type="submit"
          disabled={busy || !name.trim() || !birthDate}
        >
          {busy ? "Registering…" : "Save patient"}
        </Button>
        {canContinue && !bookingFirst && (
          <Button
            className="flex-1"
            type="submit"
            value="book"
            onClick={() => {
              intent.current = "book";
            }}
            disabled={busy || !name.trim() || !birthDate}
          >
            {busy ? "Registering…" : "Save and book appointment"}
          </Button>
        )}
      </div>
    </form>
  );
}
