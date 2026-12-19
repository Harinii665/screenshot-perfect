import { useState } from "react";
import { Sparkles, FileText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SectionLink } from "@/components/layout/SectionLink";
import { AppointmentCard } from "@/components/shared/AppointmentCard";
import {
  documents,
  patientName,
  PERSONA_PATIENT_ID,
  practitionerName,
  type Appointment,
} from "@/data/mock";
import { useDemoStore } from "@/lib/demo-store";
import {
  canDocument,
  clinicalPatients,
  recordFacts,
  validateHighlights,
  type RecordFact,
} from "@/lib/clinical";
import { formatDate } from "@/lib/format";

const inputClass = "w-full rounded-md border bg-background p-3 text-sm";
function Notice({ children }: { children: string }) {
  return (
    <p className="mb-5 rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}
function Facts({ facts }: { facts: RecordFact[] }) {
  return (
    <ul className="divide-y">
      {facts.map((f) => (
        <li key={f.id} className="py-3 first:pt-0 last:pb-0">
          <div className="text-xs font-medium text-muted-foreground">
            {f.category} · {f.id}
          </div>
          <p className="mt-1 text-sm">{f.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function ClinicalSummaries() {
  const { appointments, visitDate } = useDemoStore();
  const active = appointments.find(
    (a) => a.date === visitDate && canDocument(a) && a.status === "In consultation",
  );
  const [patientId, setPatientId] = useState(active?.patientId ?? PERSONA_PATIENT_ID);
  const p = clinicalPatients.find((p) => p.id === patientId) ?? clinicalPatients[0]!;
  return (
    <>
      <PageHeader
        title="AI patient summaries"
        description="Review a patient's recorded history and outstanding coordination items before the visit."
      />
      <Notice>
        Fictional records only. AI selects highlights from the existing demo record; it does not
        diagnose, interpret results or recommend treatment. Verify the source facts.
      </Notice>
      <SectionCard title="Select patient" className="mb-4">
        <label className="block space-y-2 text-sm font-medium">
          Patient
          <select
            className={inputClass}
            value={p.id}
            onChange={(e) => setPatientId(e.target.value)}
          >
            {clinicalPatients.map((patient) => (
              <option key={patient.id} value={patient.id}>
                {patient.name} · {patient.id}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold">{p.name}</span>
          <span className="text-muted-foreground">
            {p.id} · Age {p.age}
          </span>
          <StatusBadge status={p.registration} />
        </div>
      </SectionCard>
      <SummaryDetails key={p.id} patientId={p.id} />
      <div className="mt-4">
        <Button asChild variant="outline">
          <SectionLink workspace="clinical" section="documentation">
            Open clinical documentation
          </SectionLink>
        </Button>
      </div>
    </>
  );
}

function SummaryDetails({ patientId }: { patientId: string }) {
  const facts = recordFacts(patientId);
  const [code, setCode] = useState("");
  const [highlights, setHighlights] = useState<RecordFact[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    setBusy(true);
    setError("");
    setHighlights(null);
    try {
      const response = await fetch("/api/sevanya-clinical-summary", {
        method: "POST",
        signal: AbortSignal.timeout(18000),
        headers: { "Content-Type": "application/json", "x-demo-code": code },
        body: JSON.stringify({ patientId }),
      });
      if (!response.ok) {
        setError(
          response.status === 403
            ? "Check your demo access code."
            : "AI is temporarily unavailable. The source record remains available.",
        );
        return;
      }
      const data = await response.json();
      const selected = validateHighlights(facts, data.highlights);
      if (!selected) throw new Error("Invalid summary");
      setHighlights(selected);
      setCode("");
    } catch {
      setError("AI is temporarily unavailable. The source record remains available.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard
        title="Record overview"
        description="Existing source facts, available without AI."
      >
        <Facts facts={facts} />
      </SectionCard>
      <SectionCard
        title="AI-assisted highlights"
        description="Select relevant source facts with Groq for clinician review."
        contentClassName="space-y-4"
      >
        <label className="block space-y-2 text-sm font-medium">
          Demo access code
          <input
            className={inputClass}
            type="password"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Your existing demo access code"
          />
        </label>
        <Button disabled={busy || code.length < 16} onClick={generate}>
          <Sparkles className="size-4" /> {busy ? "Preparing summary…" : "Generate AI summary"}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-muted-foreground">
            {error}
          </p>
        )}
        {highlights ? (
          <div className="rounded-lg border bg-accent/40 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-primary">
              <ShieldCheck className="size-4" /> AI-selected highlights · source-verified
            </div>
            <Facts facts={highlights} />
            <p className="mt-3 text-xs text-muted-foreground">
              Review the complete record before using this summary.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Generate a summary to highlight existing information. No user-entered notes are sent to
            the model.
          </p>
        )}
      </SectionCard>
    </div>
  );
}

export function ClinicalDocumentation() {
  const { appointments, visitDate, visitNotes } = useDemoStore();
  const eligible = appointments
    .filter(canDocument)
    .sort(
      (a, b) =>
        Number(b.date === visitDate) - Number(a.date === visitDate) ||
        Number(b.status === "In consultation") - Number(a.status === "In consultation") ||
        b.date.localeCompare(a.date) ||
        b.time.localeCompare(a.time),
    );
  const [selectedId, setSelectedId] = useState("");
  const selected = eligible.find((a) => a.id === selectedId) ?? eligible[0];
  return (
    <>
      <PageHeader
        title="Clinical documentation"
        description="Record consultation notes and share a reviewed visit summary with the patient."
      />
      <Notice>
        Use fictional text only. Notes are saved in this demo tab, never sent to an AI provider or
        database, and reset on refresh. Only the patient-facing summary is shared in Health Records.
      </Notice>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <SectionCard
          title="Your consultations"
          description="In progress and completed visits."
          contentClassName="space-y-3"
        >
          {eligible.length ? (
            <label className="block space-y-2 text-sm font-medium">
              Consultation
              <select
                className={inputClass}
                value={selected?.id ?? ""}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {eligible.map((a) => (
                  <option key={a.id} value={a.id}>
                    {patientName(a.patientId)} · {formatDate(a.date, false)} · {a.id}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">
              No visits available. Start a consultation first.
            </p>
          )}
          {selected && (
            <>
              <AppointmentCard appointment={selected} perspective="staff" />
              <StatusBadge
                status={
                  visitNotes[selected.id]?.published
                    ? "Published"
                    : visitNotes[selected.id]
                      ? "Draft saved"
                      : "Not documented"
                }
                tone={visitNotes[selected.id]?.published ? "success" : "neutral"}
              />
            </>
          )}
          <Button asChild variant="outline">
            <SectionLink workspace="clinical" section="consultations">
              Open consultation queue
            </SectionLink>
          </Button>
        </SectionCard>
        {selected && <NoteEditor key={selected.id} appointment={selected} />}
      </div>
    </>
  );
}
function NoteEditor({ appointment }: { appointment: Appointment }) {
  const { visitNotes, saveNote } = useDemoStore();
  const existing = visitNotes[appointment.id];
  const [note, setNote] = useState(existing?.clinicianNote ?? "");
  const [summary, setSummary] = useState(existing?.patientSummary ?? "");
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState("");
  const published = !!existing?.published;
  const changed =
    note.trim() !== existing?.clinicianNote || summary.trim() !== existing?.patientSummary;
  function save(publish: boolean) {
    if (publish && !reviewed) return;
    setMessage(
      saveNote(appointment.id, note, summary, publish)
        ? publish
          ? "Published to the patient's demo Health Records."
          : "Draft saved in this tab."
        : "Unable to save this note. Check the consultation status and required fields.",
    );
  }
  return (
    <SectionCard
      title="Visit documentation"
      description={appointment.type + " · " + patientName(appointment.patientId)}
      contentClassName="space-y-4"
    >
      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
        <p className="font-medium">Recorded visit details</p>
        <p className="mt-1 text-muted-foreground">
          {formatDate(appointment.date)} · {appointment.time} ·{" "}
          {practitionerName(appointment.practitionerId)}
        </p>
      </div>
      <label className="block space-y-2 text-sm font-medium">
        Clinician notes (not shared with patient)
        <textarea
          className={inputClass}
          rows={5}
          maxLength={2000}
          disabled={published}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setReviewed(false);
            setMessage("");
          }}
          placeholder="Enter fictional observations and discussion notes."
        />
      </label>
      <label className="block space-y-2 text-sm font-medium">
        Patient-facing visit summary
        <textarea
          className={inputClass}
          rows={4}
          maxLength={1000}
          disabled={published}
          value={summary}
          onChange={(e) => {
            setSummary(e.target.value);
            setReviewed(false);
            setMessage("");
          }}
          placeholder="Enter a fictional summary of what was discussed."
        />
      </label>
      {published ? (
        <p className="flex items-center gap-2 text-sm text-success">
          <ShieldCheck className="size-4" /> Published to patient records. This demo note is
          finalized.
        </p>
      ) : (
        <>
          {appointment.status === "Completed" ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
              />{" "}
              I reviewed the fictional note and approve the patient-facing summary.
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">
              Complete the consultation before publishing its summary.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!note.trim() || !changed}
              onClick={() => save(false)}
            >
              Save draft
            </Button>
            <Button
              disabled={
                !reviewed || !note.trim() || !summary.trim() || appointment.status !== "Completed"
              }
              onClick={() => save(true)}
            >
              Publish visit summary
            </Button>
          </div>
        </>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </SectionCard>
  );
}

export function PatientHealthRecords() {
  const { appointments, visitNotes } = useDemoStore();
  const visits = appointments.filter(
    (a) =>
      a.patientId === PERSONA_PATIENT_ID && a.status === "Completed" && visitNotes[a.id]?.published,
  );
  return (
    <>
      <PageHeader
        title="Health records"
        description="Review visit summaries shared by your care team and indexed fictional documents."
      />
      <Notice>
        Fictional records only. Newly published visit summaries are shared within this demo tab and
        reset on refresh.
      </Notice>
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Visit summaries" contentClassName="space-y-3">
          {!visits.length && (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No new visit summaries have been published. Complete a consultation and publish its
              summary in the Clinical Workspace.
            </p>
          )}
          {visits.map((a) => (
            <div className="rounded-lg border p-4" key={a.id}>
              <p className="font-medium">{a.type}</p>
              <p className="text-sm text-muted-foreground">
                {practitionerName(a.practitionerId)} · {formatDate(a.date)} · {a.id}
              </p>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm">
                {visitNotes[a.id]?.patientSummary}
              </p>
            </div>
          ))}
        </SectionCard>
        <SectionCard
          title="Indexed documents"
          description="Document metadata only; files and results are not connected."
          contentClassName="space-y-3"
        >
          {documents
            .filter((d) => d.patientId === PERSONA_PATIENT_ID)
            .map((d) => (
              <div key={d.id} className="flex items-start gap-3 rounded-lg border p-3">
                <FileText className="mt-1 size-4 shrink-0 text-primary" />
                <div>
                  <p className="text-sm font-medium">{d.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.category} · {formatDate(d.date, false)} · {d.source}
                  </p>
                </div>
              </div>
            ))}
        </SectionCard>
      </div>
    </>
  );
}
