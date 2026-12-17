import { CircleCheck, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { patientName, type AiDraft } from "@/data/mock";
import { cn } from "@/lib/utils";

type DraftState = "draft" | "reviewed" | "discarded";

/**
 * AI drafts are always visually separate from verified information:
 * dashed warning-toned frame until a clinician marks them as reviewed.
 */
export function AiDraftPanel({ draft, showPatient = true }: { draft: AiDraft; showPatient?: boolean }) {
  const [state, setState] = useState<DraftState>("draft");

  if (state === "discarded") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground">
        <span>Draft {draft.id} discarded (demo only).</span>
        <Button variant="ghost" size="sm" onClick={() => setState("draft")}>
          Undo
        </Button>
      </div>
    );
  }

  const reviewed = state === "reviewed";
  return (
    <article
      className={cn(
        "rounded-lg border bg-card",
        reviewed ? "border-success/30" : "border-dashed border-warning/50",
      )}
    >
      <header
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-t-lg border-b px-4 py-2.5",
          reviewed ? "border-success/20 bg-success/5" : "border-warning/30 bg-warning/5",
        )}
      >
        <span
          className={cn(
            "inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide",
            reviewed ? "text-success" : "text-warning",
          )}
        >
          {reviewed ? (
            <CircleCheck className="size-4" aria-hidden="true" />
          ) : (
            <Sparkles className="size-4" aria-hidden="true" />
          )}
          {reviewed ? "Reviewed by clinician" : "AI-generated draft · Not verified"}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {draft.id} · {draft.generated}
        </span>
      </header>
      <div className="p-4">
        <p className="text-sm font-medium text-foreground">
          {draft.kind}
          {showPatient && ` — ${patientName(draft.patientId)} (${draft.patientId})`}
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground/90">
          {draft.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Sample content for demonstration — no AI model is connected. Drafts organise existing
          information only and never contain diagnoses, triage or treatment recommendations.
        </p>
        {!reviewed && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setState("reviewed")}>
              <CircleCheck aria-hidden="true" />
              Mark as reviewed
            </Button>
            <Button size="sm" variant="outline" onClick={() => setState("discarded")}>
              <Trash2 aria-hidden="true" />
              Discard draft
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
