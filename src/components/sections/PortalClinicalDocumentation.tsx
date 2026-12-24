import { Recommend } from "./Continuity";
import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  assistantSourceLines,
  hasContactLikeText,
  type ClinicalAssistantService,
} from "@/lib/portal-ai";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { appointmentStatusLabel } from "@/lib/portal-appointment-search";
import {
  canPublishClinicalNote,
  clinicalDraftSchema,
  documentationVisits,
  emptyClinicalDraft,
  type ClinicalDraft,
  type ClinicalDocumentationService,
  type ClinicalNote,
  type PublishedVisitSummary,
} from "@/lib/portal-documentation";
import type { PortalWorkspace } from "@/lib/portal-types";

type Visit = PortalWorkspace["appointments"][number];
const field = "block w-full rounded-md border bg-background p-3 text-sm";
const date = (v: string, zone: string) => {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: zone,
    }).format(new Date(v));
  } catch {
    return "Date unavailable";
  }
};

// The injected authenticated adapter persists only explicitly submitted notes.
export function PortalClinicalDocumentation({
  workspace: w,
  service,
  assistant,
}: {
  workspace: PortalWorkspace;
  service: ClinicalDocumentationService;
  assistant?: ClinicalAssistantService | undefined;
}) {
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const visits = documentationVisits(w).sort(
    (a, b) => (Date.parse(b.startsAt) || 0) - (Date.parse(a.startsAt) || 0),
  );
  const visit = visits.find((a) => a.id === selected);
  const visible = visits.filter((a) =>
    [a.patientName, a.patientRecordNumber, a.type]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  if (w.role !== "doctor" || !w.organization.isFictional) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
      <SectionCard
        title="Assigned consultations"
        description="Only your active or completed consultations can be documented."
      >
        <label className="block text-sm font-medium">
          Find consultation
          <input
            className={field + " mt-1"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Patient name or ID"
          />
        </label>
        {dirty && (
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            Save or discard your current changes before switching visits.
          </p>
        )}
        <div className="mt-3 space-y-2">
          {visible.map((a) => (
            <button
              type="button"
              className={
                "w-full rounded-lg border p-3 text-left text-sm " +
                (selected === a.id ? "border-primary bg-primary/10" : "hover:bg-muted")
              }
              key={a.id}
              aria-pressed={selected === a.id}
              disabled={dirty && selected !== a.id}
              onClick={() => setSelected(a.id)}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-medium">{a.patientName}</span>
                <StatusBadge status={appointmentStatusLabel(a.status)} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {a.patientRecordNumber} · {date(a.startsAt, w.clinic?.timezone ?? "UTC")}
              </p>
            </button>
          ))}
          {!visible.length && (
            <p className="text-sm text-muted-foreground">No matching assigned consultations.</p>
          )}
        </div>
      </SectionCard>
      {visit ? (
        <NoteEditor
          key={w.organization.id + ":" + visit.id}
          w={w}
          visit={visit}
          service={service}
          assistant={assistant}
          onDirty={setDirty}
        />
      ) : (
        <SectionCard title="Consultation documentation">
          <p className="text-sm text-muted-foreground">Select an assigned consultation.</p>
        </SectionCard>
      )}
    </div>
  );
}

function NoteEditor({
  w,
  visit,
  service,
  assistant,
  onDirty,
}: {
  w: PortalWorkspace;
  visit: Visit;
  service: ClinicalDocumentationService;
  assistant?: ClinicalAssistantService | undefined;
  onDirty: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState<ClinicalDraft>(emptyClinicalDraft);
  const [note, setNote] = useState<ClinicalNote | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [aiError, setAiError] = useState("");
  const [fictionalOnly, setFictionalOnly] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const lock = useRef(false);
  const live = useRef(true);
  const key = { organizationId: w.organization.id, appointmentId: visit.id };
  const keyRef = useRef(key);
  const srv = useRef(service);
  srv.current = service;
  const [reload, setReload] = useState(0);
  function applyNote(n: ClinicalNote | null) {
    setNote(n);
    setSuggestion("");
    setAiError("");
    setDraft(
      n
        ? { clinicianNote: n.clinicianNote, patientSummary: n.patientSummary, followUp: n.followUp }
        : emptyClinicalDraft,
    );
    onDirty(false);
  }
  useEffect(() => {
    live.current = true;
    let current = true;
    setLoaded(false);
    setError("");
    setReview(false);
    srv.current
      .load(keyRef.current)
      .then((result) => {
        if (!current) return;
        if (
          !result.ok ||
          (result.note && result.note.appointmentId !== keyRef.current.appointmentId)
        ) {
          setError("Unable to load the authorised note.");
          return;
        }
        applyNote(result.note);
        setLoaded(true);
      })
      .catch(() => {
        if (current) setError("Unable to load the note.");
      });
    return () => {
      current = false;
      live.current = false;
    };
    // The component is keyed by organisation and visit. Explicit reload only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);
  const dirty =
    JSON.stringify(draft) !==
    JSON.stringify(
      note
        ? {
            clinicianNote: note.clinicianNote,
            patientSummary: note.patientSummary,
            followUp: note.followUp,
          }
        : emptyClinicalDraft,
    );
  function update(k: keyof ClinicalDraft, value: string) {
    const next = { ...draft, [k]: value };
    setDraft(next);
    setSuggestion("");
    setAiError("");
    setReview(false);
    setStatus("");
    onDirty(
      JSON.stringify(next) !==
        JSON.stringify(
          note
            ? {
                clinicianNote: note.clinicianNote,
                patientSummary: note.patientSummary,
                followUp: note.followUp,
              }
            : emptyClinicalDraft,
        ),
    );
  }
  async function proposeStructure() {
    if (!assistant || !fictionalOnly || lock.current || !loaded || note?.publishedAt) return;
    if (
      !assistantSourceLines(draft.clinicianNote) ||
      draft.clinicianNote.length > 4000 ||
      hasContactLikeText(draft.clinicianNote)
    ) {
      setAiError(
        "Enter 2–16 separate fictional note lines (up to 4,000 characters) without contact details or record IDs.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    setAiError("");
    setSuggestion("");
    setReview(false);
    try {
      const result = await assistant({ ...key, source: draft.clinicianNote, fictionalOnly: true });
      if (!live.current) return;
      if (!result.ok || !result.suggestion || result.suggestion.length > 10000) {
        setAiError("AI structure unavailable. Your original note is unchanged.");
        return;
      }
      setSuggestion(result.suggestion);
    } catch {
      if (live.current) setAiError("AI structure unavailable. Your original note is unchanged.");
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function save() {
    if (lock.current || !loaded || note?.publishedAt) return;
    const valid = clinicalDraftSchema.safeParse(draft);
    if (!valid.success) {
      setError("Enter clinician notes within the displayed character limits.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    setReview(false);
    try {
      const result = await service.saveDraft({
        ...key,
        draft: valid.data,
        expectedUpdatedAt: note?.updatedAt ?? null,
      });
      if (!live.current) return;
      if (!result.ok || result.note.appointmentId !== visit.id || result.note.publishedAt) {
        setError("Draft was not confirmed. Reload the saved note before trying again.");
        setLoaded(false);
        return;
      }
      applyNote(result.note);
      setStatus("Draft saved.");
    } catch {
      if (live.current) {
        setError("Draft was not confirmed. Reload before retrying.");
        setLoaded(false);
      }
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function publish() {
    if (
      lock.current ||
      !loaded ||
      !review ||
      dirty ||
      !note ||
      !canPublishClinicalNote(visit, note)
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    setReview(false);
    try {
      const result = await service.publish({ ...key, expectedUpdatedAt: note.updatedAt });
      if (!live.current) return;
      if (!result.ok || !result.note.publishedAt || result.note.appointmentId !== visit.id) {
        setError("Publication was not confirmed. Reload before retrying.");
        setLoaded(false);
        return;
      }
      applyNote(result.note);
      setStatus("Patient summary published.");
    } catch {
      if (live.current) {
        setError("Publication was not confirmed. Reload before retrying.");
        setLoaded(false);
      }
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  return (
    <SectionCard
      title="Consultation documentation"
      description={visit.patientName + " · " + (visit.patientRecordNumber ?? "")}
    >
      {error && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="mb-3 text-sm text-success">
          {status}
        </p>
      )}
      {!loaded ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {error
              ? "Reloading replaces unsaved edits with the stored note."
              : "Loading saved note…"}
          </p>
          {error && (
            <Button
              variant="outline"
              onClick={() => {
                onDirty(false);
                setReload((r) => r + 1);
              }}
            >
              Reload saved note
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <StatusBadge status={note?.publishedAt ? "Published" : note ? "Draft" : "Not saved"} />
            <span className="text-xs text-muted-foreground">Fictional test records only</span>
          </div>
          <label className="block space-y-1 text-sm font-medium">
            Private clinician notes{" "}
            <span className="text-xs text-muted-foreground">(10,000 characters)</span>
            <textarea
              rows={6}
              className={field}
              disabled={busy || !!note?.publishedAt}
              maxLength={10000}
              value={draft.clinicianNote}
              onChange={(e) => update("clinicianNote", e.target.value)}
            />
          </label>
          {assistant && !note?.publishedAt && (
            <div className="space-y-3 rounded-md border p-3">
              <h3 className="text-sm font-medium">AI draft assistant</h3>
              <p className="text-xs text-muted-foreground">
                Enter separate lines of fictional clinician notes above. Groq organises your
                original statements into sections. It cannot add medical findings or approve a note.
              </p>
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={fictionalOnly}
                  disabled={busy}
                  onChange={(e) => setFictionalOnly(e.target.checked)}
                />
                I confirm these are fictional, non-identifying statements and may be sent to Groq.
              </label>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !fictionalOnly || !draft.clinicianNote.trim()}
                onClick={proposeStructure}
              >
                <Sparkles className="size-4" /> Suggest note structure
              </Button>
              {aiError && (
                <p role="alert" className="text-xs text-destructive">
                  {aiError}
                </p>
              )}
              {suggestion && (
                <div className="space-y-2 rounded-md bg-muted/50 p-3">
                  <h4 className="text-sm font-medium">Review AI-assisted draft</h4>
                  <p className="text-sm whitespace-pre-wrap">{suggestion}</p>
                  <p className="text-xs text-muted-foreground">
                    Check the section labels and every original statement. Applying this only edits
                    the unsaved private notes; it does not save or publish.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => update("clinicianNote", suggestion)}
                    >
                      Use suggested structure
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setSuggestion("")}
                    >
                      Dismiss suggestion
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
          <label className="block space-y-1 text-sm font-medium">
            Patient-facing consultation summary (3,000 characters)
            <textarea
              rows={4}
              className={field}
              disabled={busy || !!note?.publishedAt}
              maxLength={3000}
              value={draft.patientSummary}
              onChange={(e) => update("patientSummary", e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Clinician-authored follow-up instructions (2,000 characters)
            <textarea
              rows={3}
              className={field}
              disabled={busy || !!note?.publishedAt}
              maxLength={2000}
              value={draft.followUp}
              onChange={(e) => update("followUp", e.target.value)}
            />
          </label>
          {!note?.publishedAt && (
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer">Preview what the patient will see</summary>
              <p className="my-3 whitespace-pre-wrap">
                {draft.patientSummary || "No summary entered."}
              </p>
              <strong>Follow-up instructions</strong>
              <p className="whitespace-pre-wrap">{draft.followUp || "None entered."}</p>
            </details>
          )}
          {dirty && (
            <p className="rounded-md bg-muted p-3 text-sm">
              Unsaved edits. Save the draft before reviewing the patient summary. Refreshing or
              leaving may discard your changes.
            </p>
          )}
          {!note?.publishedAt && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !dirty} onClick={save}>
                Save draft
              </Button>
              <Button
                variant="outline"
                disabled={busy || !dirty}
                onClick={() => {
                  applyNote(note);
                  setReview(false);
                  setError("");
                }}
              >
                Discard edits
              </Button>
              <Button
                variant="outline"
                disabled={busy || dirty || !canPublishClinicalNote(visit, note)}
                onClick={() => setReview(true)}
              >
                Review for publication
              </Button>
            </div>
          )}
          {visit.status !== "completed" && !note?.publishedAt && (
            <p className="text-xs text-muted-foreground">
              Complete the consultation and save a patient-facing summary before publication.
            </p>
          )}
          {review && note && (
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="font-semibold text-sm">Patient-visible preview</h3>
              <p className="text-sm whitespace-pre-wrap">{note.patientSummary}</p>
              {note.followUp && <p className="text-sm whitespace-pre-wrap">{note.followUp}</p>}
              <p className="text-xs text-muted-foreground">
                Private clinician notes are not included. Confirm only after checking the summary
                and follow-up instructions. Publication is final in this version.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={publish}>
                  Confirm publication
                </Button>
                <Button variant="outline" onClick={() => setReview(false)}>
                  Back to editing
                </Button>
              </div>
            </div>
          )}
          {note?.publishedAt && <Recommend w={w} id={visit.id} />}
          {note?.publishedAt && (
            <p className="text-xs text-muted-foreground">
              Published notes are read-only in this version.
            </p>
          )}
        </div>
      )}
    </SectionCard>
  );
}

export function PortalPublishedVisitSummaries({
  workspace: w,
  summaries,
}: {
  workspace: PortalWorkspace;
  summaries: PublishedVisitSummary[];
}) {
  if (w.role !== "patient" || !w.organization.isFictional) return null;
  const patients = new Set(w.patients.map((p) => p.id));
  const visible = summaries.filter(
    (s) =>
      patients.has(s.patientId) &&
      s.publishedAt &&
      w.appointments.some(
        (a) => a.id === s.appointmentId && a.patientId === s.patientId && a.status === "completed",
      ),
  );
  return (
    <SectionCard
      title="Published consultation summaries"
      description="Summaries and follow-up instructions released by your care team."
    >
      {visible.map((s) => {
        const visit = w.appointments.find((a) => a.id === s.appointmentId)!;
        const patient = w.patients.find((p) => p.id === s.patientId)!;
        return (
          <article key={s.appointmentId} className="space-y-2 rounded-lg border p-4 mb-3">
            <h3 className="text-sm font-semibold">
              {visit.type} · {patient.name}
            </h3>
            <p className="text-xs text-muted-foreground">
              {visit.practitionerName} · {date(visit.startsAt, w.clinic?.timezone ?? "UTC")}
            </p>
            <p className="text-xs text-muted-foreground">
              Published {date(s.publishedAt, w.clinic?.timezone ?? "UTC")}
            </p>
            <p className="text-sm whitespace-pre-wrap">{s.summary}</p>
            {s.followUp && (
              <>
                <h3 className="text-sm font-medium">Follow-up instructions</h3>
                <p className="text-sm whitespace-pre-wrap">{s.followUp}</p>
              </>
            )}
          </article>
        );
      })}
      {!visible.length && (
        <p className="text-sm text-muted-foreground">
          No published consultation summaries for the loaded visits.
        </p>
      )}
      {typeof w.appointmentsTotal === "number" && w.appointmentsTotal > w.appointments.length && (
        <p className="text-xs text-muted-foreground">
          Only summaries associated with the loaded appointments are displayed.
        </p>
      )}
    </SectionCard>
  );
}
