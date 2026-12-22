import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Sparkles, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { askPortalPatientAssistant } from "@/lib/portal.functions";
import {
  patientTopics,
  type PatientAnswer,
  type PatientAssistantInput,
  type PatientAssistantService,
} from "@/lib/portal-patient-assistant";
import type { PortalWorkspace } from "@/lib/portal-types";

const ask: PatientAssistantService = (data) => askPortalPatientAssistant({ data });
type Exchange = { question: string; answer: PatientAnswer };

export function PortalPatientAssistant({
  workspace,
  service = ask,
}: {
  workspace: PortalWorkspace;
  service?: PatientAssistantService;
}) {
  if (workspace.role !== "patient" || !workspace.organization.isFictional) return null;
  return (
    <AssistantSession
      key={workspace.organization.id}
      organizationId={workspace.organization.id}
      service={service}
    />
  );
}

function AssistantSession({
  organizationId,
  service,
}: {
  organizationId: string;
  service: PatientAssistantService;
}) {
  const [question, setQuestion] = useState("");
  const [allowAI, setAllowAI] = useState(false);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0);
  const pending = useRef(false);
  useEffect(
    () => () => {
      revision.current++;
      pending.current = false;
    },
    [],
  );
  function clear() {
    revision.current++;
    pending.current = false;
    setExchanges([]);
    setQuestion("");
    setError("");
    setBusy(false);
    setAllowAI(false);
  }
  async function submit(input: PatientAssistantInput, label: string) {
    if (pending.current) return;
    pending.current = true;
    const request = ++revision.current;
    setBusy(true);
    setError("");
    try {
      const result = await service(input);
      if (request !== revision.current) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Only display suggested question labels; don't retain potentially identifying
      // free text in the transcript after it has been processed.
      setExchanges((previous) =>
        [...previous, { question: label, answer: result.answer }].slice(-6),
      );
      setQuestion("");
    } catch {
      if (request === revision.current)
        setError("Unable to load an answer. Please try again or open the portal section.");
    } finally {
      if (request === revision.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <SectionCard
        title="Ask about your care"
        description="Choose a question to read your current saved records without sending anything to AI."
      >
        <div className="flex flex-col gap-2">
          {patientTopics.map((topic) => (
            <Button
              key={topic.value}
              variant="outline"
              className="h-auto justify-start whitespace-normal text-left"
              disabled={busy}
              onClick={() =>
                void submit({ organizationId, kind: "topic", topic: topic.value }, topic.label)
              }
            >
              {topic.label}
            </Button>
          ))}
        </div>
      </SectionCard>
      <SectionCard
        title="Patient assistant"
        action={
          <Button variant="ghost" size="sm" onClick={clear}>
            <Trash2 aria-hidden="true" /> Clear
          </Button>
        }
        contentClassName="space-y-4"
      >
        <div className="flex gap-3 rounded-lg border bg-accent/30 p-3 text-sm">
          <Sparkles className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <p>
            Read-only help with your linked fictional records. I cannot give medical advice, change
            appointments or read private clinician notes.
          </p>
        </div>
        <div aria-live="polite" className="space-y-3">
          {exchanges.map((exchange, index) => (
            <div key={index} className="space-y-2">
              <div className="ml-auto w-fit max-w-full rounded-lg bg-accent px-3 py-2 text-sm break-words">
                {exchange.question}
              </div>
              <div className="rounded-lg border p-3 space-y-3">
                <p className="text-sm">{exchange.answer.message}</p>
                {exchange.answer.records.map((record, n) => (
                  <div key={n} className="rounded-md bg-muted/50 p-3 space-y-1 text-sm break-words">
                    <p className="font-medium">{record.title}</p>
                    {record.details.map((detail, i) => (
                      <p key={i} className="text-muted-foreground">
                        {detail}
                      </p>
                    ))}
                    {record.summary && <p className="whitespace-pre-wrap">{record.summary}</p>}
                    {record.followUp && (
                      <>
                        <p className="font-medium pt-2">Published follow-up instructions</p>
                        <p className="whitespace-pre-wrap">{record.followUp}</p>
                      </>
                    )}
                  </div>
                ))}
                {exchange.answer.section && (
                  <Link
                    to="/portal"
                    search={{ section: exchange.answer.section }}
                    className="text-sm font-medium text-primary underline underline-offset-2"
                  >
                    Open source records
                  </Link>
                )}
                {exchange.answer.aiUsed && (
                  <p className="text-xs text-muted-foreground">
                    AI matched your question to a supported topic. The answer is from saved records.
                  </p>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <p role="status" className="text-sm text-muted-foreground">
              Checking your records…
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!question.trim()) return;
            void submit(
              { organizationId, kind: "question", question: question.trim(), allowAI },
              "Your question",
            );
          }}
        >
          <label className="block text-sm font-medium" htmlFor="patient-assistant-question">
            Ask a question
          </label>
          <textarea
            id="patient-assistant-question"
            className="w-full min-h-20 rounded-md border bg-background p-3 text-sm"
            maxLength={240}
            placeholder="When is my next visit?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={busy}
          />
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={allowAI}
              onChange={(e) => setAllowAI(e.target.checked)}
              disabled={busy}
              className="mt-1 accent-primary"
            />
            <span>
              Allow Groq to understand unfamiliar fictional, non-identifying questions. Do not enter
              names, medical details or contact information. Saved records are never sent to Groq.
            </span>
          </label>
          <Button type="submit" disabled={busy || !question.trim()}>
            <Send aria-hidden="true" /> Ask
          </Button>
          <p className="text-xs text-muted-foreground">
            Questions are handled independently. Conversation history is not saved.
          </p>
        </form>
      </SectionCard>
    </div>
  );
}
