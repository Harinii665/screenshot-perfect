import type { Plan } from "@/lib/continuity";
import { clinicDate } from "@/lib/portal-appointments";
import { preVisitPatients } from "@/lib/portal-previsit";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import type { PortalWorkspace as W } from "@/lib/portal-types";
import { field, useAction, useCare } from "@/lib/use-continuity";
import { decodeHandoff, encodeHandoff } from "@/lib/document-handoff";
import { extractIndex } from "@/lib/continuity";
import type { DocumentKind } from "@/lib/document-review";

type Report = {
  id: string;
  date: string;
  kind: string;
  provider: string;
  text: string[];
  checked: string | null;
};
type RecordSet = { reports: Report[]; history: { date: string; summary: string; plan: string }[] };
export function ShareFile({
  w,
  file,
  kind,
  pages,
  onShared,
}: {
  w: W;
  file: File;
  kind: DocumentKind;
  pages: string[];
  onShared: () => void;
}) {
  const [patient, select] = useState(
    w.role === "patient" && w.patients.length === 1 ? w.patients[0]!.id : "",
  );
  const [provider, choose] = useState("");
  const [consent, agree] = useState(false);
  const [date, setDate] = useState("");
  const [message, say] = useState("");
  const [saving, lock] = useState(false);
  const [sent, finish] = useState(false);
  const { run, pending, message: error } = useAction(w);
  const person = w.patients.find((p) => p.id === patient);
  const providers = w.practitioners.filter((d) =>
    w.appointments.some(
      (a) =>
        a.patientId === patient &&
        a.practitionerId === d.id &&
        !["cancelled", "no_show"].includes(a.status),
    ),
  );
  const patientLine = pages
    .join("\n")
    .match(/^\s*Patient(?: name)?\s*:\s*(.+)$/im)?.[1]
    ?.replace(/\(fictional\)/gi, "")
    .trim();
  const mismatch = !!(
    person &&
    patientLine &&
    patientLine.toLowerCase() !== person.name.trim().toLowerCase()
  );
  async function submit() {
    if (!consent || !person || mismatch || !provider || !date || saving || sent) return;
    lock(true);
    try {
      const payload = encodeHandoff(
        file.type,
        new Uint8Array(await file.arrayBuffer()),
        kind,
        pages,
      );
      if (new TextEncoder().encode(payload).length > 2750000) {
        say("Use a smaller file for sharing (up to 2 MB of original data).");
        return;
      }
      await run("share", { patient, provider, date, payload: JSON.parse(payload), consent }, () => {
        finish(true);
        say("Shared with the selected practitioner. Clinical review pending.");
        onShared();
      });
    } catch {
      say("Check the file and try again.");
    } finally {
      lock(false);
    }
  }
  return (
    <fieldset
      disabled={pending || saving || sent}
      className="space-y-3 rounded-xl border p-4 text-sm"
    >
      <legend className="font-semibold">Optional sharing · fictional records only</legend>
      <p>
        Sharing saves a copy of the original and reviewed text in this test workspace. Choose the
        matching record and assigned doctor.
      </p>
      <label className="block">
        Patient{" "}
        <select
          className={field}
          value={patient}
          onChange={(e) => {
            select(e.target.value);
            choose("");
            agree(false);
          }}
        >
          <option value="">Choose patient</option>
          {w.patients.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name} · {p.recordNumber}
            </option>
          ))}
        </select>
      </label>
      {mismatch && (
        <p role="alert">
          The name on this sample differs from the selected record. Use a matching fictional
          document.
        </p>
      )}
      <label className="block">
        Assigned doctor{" "}
        <select
          value={provider}
          className={field}
          onChange={(e) => {
            choose(e.target.value);
            agree(false);
          }}
        >
          <option value="">Choose doctor</option>
          {providers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Document date{" "}
        <input
          className={field}
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            agree(false);
          }}
        />
      </label>
      <label className="block">
        <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} /> I
        verified the fictional identity and have permission to share both copies with this doctor.
      </label>
      <Button type="button" disabled={mismatch || !consent || !provider || !date} onClick={submit}>
        Share reviewed document
      </Button>
      <p role="status">{error || message}</p>
    </fieldset>
  );
}
export function DoctorReports({ w }: { w: W }) {
  const [id, select] = useState("");
  const assigned = preVisitPatients(w);
  return (
    <section className="mb-5 rounded-xl border bg-card p-4">
      <label>
        Shared documents for{" "}
        <select className={field} value={id} onChange={(e) => select(e.target.value)}>
          <option value="">Choose assigned patient</option>
          {assigned.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.recordNumber}
            </option>
          ))}
        </select>
      </label>
      {assigned.some((p) => p.id === id) && <Timeline key={id} patient={id} w={w} />}
    </section>
  );
}
export function useChart(w: W, patient: string) {
  return useCare<RecordSet>(w, "timeline", patient);
}
export function Timeline({ w, patient }: { w: W; patient: string }) {
  const records = useChart(w, patient);
  return <TimelineView key={patient} w={w} records={records} />;
}
export function TimelineView({ w, records }: { w: W; records: ReturnType<typeof useChart> }) {
  const { data, error, reload } = records;
  const { run, pending, message } = useAction(w);
  const [open, show] = useState("");
  const [view, load] = useState("");
  const [problem, fail] = useState("");
  useEffect(
    () => () => {
      if (view) URL.revokeObjectURL(view);
    },
    [view],
  );
  async function original(payload: unknown, id: string) {
    show("");
    load("");
    fail("");
    try {
      const file = decodeHandoff(JSON.stringify(payload)).original;
      const url = URL.createObjectURL(file);
      show(id);
      load(url);
    } catch {
      fail("Unable to open this original. Request a new copy.");
    }
  }
  return (
    <section className="my-4 space-y-3 rounded-xl border bg-card p-4 text-sm">
      <h3 className="font-semibold">Medical timeline · newest first</h3>
      <p>
        Includes shared reports and published summaries. Check review status before use. Highlights
        are verbatim excerpts and can omit details. Verify the source.
      </p>
      {error || message || problem}
      {!data?.reports.length && !error && <p>No shared documents loaded.</p>}
      {data &&
        [
          ...data.reports.map((d) => ({
            date: d.date,
            item: (
              <details key={d.id} className="rounded-lg border p-3">
                <summary className="cursor-pointer">
                  {d.date} · {d.kind} · {d.provider} ·{" "}
                  {d.checked ? "Reviewed by doctor" : "Awaiting review"}
                </summary>
                <h4 className="mt-3 font-medium">Extracted highlights</h4>
                {extractIndex(d.text).map((e, i) => (
                  <p className="break-words" key={i}>
                    Page {e.page} · {e.line}
                  </p>
                ))}
                <details>
                  <summary className="cursor-pointer py-3">Full reviewed transcription</summary>
                  {d.text.map((t, i) => (
                    <p className="whitespace-pre-wrap break-words" key={i}>
                      {t}
                    </p>
                  ))}
                </details>
                <Button
                  disabled={pending}
                  onClick={() => run("read", { id: d.id }, (payload) => original(payload, d.id))}
                >
                  Load original report
                </Button>
                {open === d.id && view && (
                  <a
                    className="mx-2 underline"
                    href={view}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View original report
                  </a>
                )}
                {w.role === "doctor" && !d.checked && open === d.id && view && (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (
                        window.confirm(
                          "I checked the original against the transcription and verified the patient.",
                        )
                      )
                        void run("verify", { id: d.id }, reload);
                    }}
                  >
                    Record review
                  </Button>
                )}
                {w.role === "patient" && (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove the shared copy? This cannot recall downloaded copies.",
                        )
                      )
                        void run("withdraw", { id: d.id }, () => {
                          if (view) URL.revokeObjectURL(view);
                          load("");
                          reload();
                        });
                    }}
                  >
                    Remove shared copy
                  </Button>
                )}
              </details>
            ),
          })),
          ...data.history.map((h, i) => {
            const date = clinicDate(new Date(h.date), w.clinic?.timezone ?? "Asia/Kolkata");
            return {
              date,
              item: (
                <details className="rounded-lg border p-3" key={"visit" + i}>
                  <summary className="cursor-pointer">{date} · Published summary</summary>
                  <p>{h.summary}</p>
                  <p>{h.plan}</p>
                </details>
              ),
            };
          }),
        ]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((entry) => entry.item)}
      <Button variant="outline" size="sm" onClick={reload}>
        Refresh documents
      </Button>
    </section>
  );
}

export function ReviewContext({
  w,
  patient,
  records,
}: {
  w: W;
  patient: string;
  records: ReturnType<typeof useChart>;
}) {
  const plans = useCare<Plan[]>(w, "returns");
  const reports = records.data?.reports.filter((r) => r.checked) ?? [];
  const previous = records.data?.history[0];
  const relevant = plans.data?.filter((p) => p.patient === patient) ?? [];
  return (
    <div className="space-y-3 border-t pt-3 text-sm">
      <h4 className="font-semibold">Chart highlights · selected locally</h4>
      <p>
        Excerpts from reviewed reports, the latest published summary and follow-up records. Check
        the timeline for full context.
      </p>
      {(records.error || plans.error) && (
        <p role="status">Some chart records could not be loaded.</p>
      )}
      {!records.data && !records.error && <p>Loading chart…</p>}
      {reports.slice(0, 3).map((r) => (
        <div key={r.id}>
          <strong>
            {r.date} · {r.kind} · Reviewed
          </strong>
          {extractIndex(r.text)
            .filter((e) => !/^patient|^report date/i.test(e.line))
            .slice(0, 3)
            .map((e, i) => (
              <p key={i} className="break-words">
                Page {e.page} · {e.line}
              </p>
            ))}
        </div>
      ))}
      {previous && (
        <div>
          <strong>Latest published visit</strong>
          <p>{previous.summary}</p>
          <p>{previous.plan}</p>
        </div>
      )}
      {relevant.slice(0, 3).map((p) => (
        <p key={p.id}>
          Follow-up due {p.date} · {p.state}
        </p>
      ))}
      {records.data && plans.data && !previous && !reports.length && !relevant.length && (
        <p>No reviewed history available for these highlights.</p>
      )}
    </div>
  );
}
