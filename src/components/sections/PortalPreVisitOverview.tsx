import { TimelineView, useChart, ReviewContext } from "./ChartFiles";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { Sparkles } from "lucide-react";
import {
  preVisitFacts,
  preVisitPatients,
  validatePreVisitHighlights,
  type PreVisitFact,
  type PreVisitHighlightsService,
} from "@/lib/portal-previsit";
import type { PortalWorkspace } from "@/lib/portal-types";
function Facts({ facts }: { facts: PreVisitFact[] }) {
  return (
    <ul className="divide-y">
      {facts.map((f) => (
        <li className="py-3 first:pt-0 last:pb-0" key={f.id}>
          <p className="text-xs font-medium text-muted-foreground">{f.category}</p>
          <p className="mt-1 text-sm">{f.text}</p>
        </li>
      ))}
    </ul>
  );
}
export function PortalPreVisitOverview({
  workspace: w,
  service,
}: {
  workspace: PortalWorkspace;
  service?: PreVisitHighlightsService | undefined;
}) {
  const patients = preVisitPatients(w);
  const [patientId, setPatientId] = useState("");
  const [query, setQuery] = useState("");
  if (w.role !== "doctor" || !w.organization.isFictional) return null;
  const visible = patients.filter((p) =>
    (p.name + " " + p.recordNumber).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = visible.find((p) => p.id === patientId);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(225px,1fr)_minmax(0,2fr)]">
      <SectionCard title="Select assigned patient">
        <label className="block text-sm font-medium">
          Find patient
          <input
            className="mt-1 w-full rounded-md border bg-background p-2.5 text-sm"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPatientId("");
            }}
            placeholder="Name or record ID"
          />
        </label>
        <div className="mt-3 max-h-[480px] space-y-2 overflow-y-auto">
          {visible.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === patientId}
              onClick={() => setPatientId(p.id)}
              className={
                "w-full rounded-lg border p-3 text-left text-sm " +
                (p.id === patientId ? "border-primary bg-primary/10" : "hover:bg-muted")
              }
            >
              <p className="font-medium">{p.name}</p>
              <p className="text-xs text-muted-foreground">{p.recordNumber}</p>
            </button>
          ))}
        </div>
        {!visible.length && (
          <p className="mt-3 text-sm text-muted-foreground">No matching assigned patients.</p>
        )}
      </SectionCard>
      {selected ? (
        <Details
          key={w.organization.id + ":" + selected.id}
          workspace={w}
          id={selected.id}
          service={service}
        />
      ) : (
        <SectionCard title="Pre-visit overview">
          <p className="text-sm text-muted-foreground">
            Select an assigned patient to review available source facts.
          </p>
        </SectionCard>
      )}
    </div>
  );
}
function Details({
  workspace: w,
  id,
  service,
}: {
  workspace: PortalWorkspace;
  id: string;
  service?: PreVisitHighlightsService | undefined;
}) {
  const records = useChart(w, id);
  const facts = preVisitFacts(w, id);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const highlights = selected ? validatePreVisitHighlights(facts, selected) : null;
  const patient = w.patients.find((p) => p.id === id);
  async function generate() {
    if (!service || busy || !facts.length) return;
    setBusy(true);
    setError("");
    setSelected(null);
    try {
      const result = await service.select({ organizationId: w.organization.id, patientId: id });
      if (!result.ok || !validatePreVisitHighlights(facts, result.factIds)) {
        setError("Highlights could not be verified. Review source facts instead.");
        return;
      }
      setSelected(result.factIds);
    } catch {
      setError("AI highlights are unavailable. Review source facts instead.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <SectionCard
        title={patient?.name ?? "Patient overview"}
        description="Registration and up to 20 assigned appointment records from the loaded workspace."
      >
        <p className="mb-4 break-words rounded-md bg-muted p-3 text-sm">
          Record {patient?.recordNumber} · Times in {w.clinic?.timezone ?? "UTC"}
        </p>
        <Facts facts={facts} />
        <details className="my-3">
          <summary className="cursor-pointer font-medium">
            Open medical timeline and original reports
          </summary>
          <TimelineView key={id} w={w} records={records} />
        </details>
        <p className="mt-4 text-xs text-muted-foreground">
          Clinical notes, allergies, medication history and diagnostic results are not connected as
          structured feeds. Review shared reports separately. Missing information must not be
          interpreted as a normal finding.
        </p>
        {typeof w.appointmentsTotal === "number" && w.appointmentsTotal > w.appointments.length && (
          <p className="mt-2 text-xs text-muted-foreground">
            Some authorised appointments were not loaded.
          </p>
        )}
      </SectionCard>
      {service && (
        <SectionCard
          title="AI-assisted highlights"
          description="AI ranks the loaded appointment facts for review using anonymous status information. It does not receive patient names, notes or record IDs."
        >
          <div className="mb-3">
            <Button disabled={busy || !facts.length} onClick={generate}>
              <Sparkles className="size-4" />
              {busy ? "Reviewing facts…" : "Generate highlights"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {highlights && <Facts facts={highlights} />}
          <ReviewContext records={records} key={id} w={w} patient={id} />
        </SectionCard>
      )}
    </div>
  );
}
