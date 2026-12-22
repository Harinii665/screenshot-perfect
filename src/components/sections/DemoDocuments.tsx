import { createClientOnlyFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { FileText, ScanText, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  documentFileError,
  MAX_PAGE_TEXT,
  reviewReady,
  type DocumentKind,
  type ReviewPage,
} from "@/lib/document-review";

const loadEngine = createClientOnlyFn(() => import("@/lib/document-ocr.client"));

const kinds: DocumentKind[] = ["Report", "Prescription", "Discharge summary", "Other"];
export function DemoDocuments() {
  const [fictional, setFictional] = useState(false);
  const [file, setFile] = useState<File>();
  const [pages, setPages] = useState<ReviewPage[]>([]);
  const [index, setIndex] = useState(0);
  const [kind, setKind] = useState<DocumentKind>("Report");
  const [confirmed, setConfirmed] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => active.current?.abort(), []);

  const clear = () => {
    active.current?.abort();
    active.current = null;
    setFile(undefined);
    setPages([]);
    setIndex(0);
    setConfirmed(false);
    setReviewed(false);
    setProgress("");
    setError("");
    if (input.current) input.current.value = "";
  };
  const selectFile = (selected?: File) => {
    clear();
    if (!selected || !fictional) return;
    const invalid = documentFileError(selected);
    if (invalid) {
      setError(invalid);
      return;
    }
    setFile(selected);
  };
  const run = async (sample: boolean) => {
    if (!fictional || active.current || (!sample && !file)) return;
    const controller = new AbortController();
    active.current = controller;
    setPages([]);
    setIndex(0);
    setConfirmed(false);
    setReviewed(false);
    setError("");
    setProgress("Preparing document…");
    // Bound the UI wait; abort the worker and ignore stale replies.
    const timeout = window.setTimeout(() => {
      controller.abort();
      if (active.current === controller) {
        setError("Extraction timed out. Try a smaller document.");
        setProgress("");
        active.current = null;
      }
    }, 120_000);
    try {
      const engine = await loadEngine();
      const selected = sample ? await engine.fictionalSample() : file!;
      if (controller.signal.aborted) return;
      setFile(selected);
      const result = await engine.extractDocument(selected, controller.signal, (message) => {
        if (active.current === controller && !controller.signal.aborted) setProgress(message);
      });
      if (active.current === controller && !controller.signal.aborted) setPages(result);
    } catch {
      if (active.current === controller && !controller.signal.aborted)
        setError(
          "Could not extract this document. Use a clear PNG, JPEG or PDF of up to five pages and 8 MB.",
        );
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setProgress("");
      }
    }
  };
  const page = pages[index];
  return (
    <>
      <PageHeader
        title="Documents"
        description="Extract and review text from fictional medical documents."
      />
      <div className="mb-5 rounded-lg border border-warning/30 bg-warning/5 p-4 text-sm">
        <strong>Local document demo only.</strong> Use fictional files only. English printed text is
        supported. Files and extracted text are processed in this browser session, not uploaded,
        shared with staff, or saved to the database.
      </div>
      <section className="space-y-4 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Choose a document</h2>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={fictional}
            onChange={(event) => {
              clear();
              setFictional(event.target.checked);
            }}
            className="mt-0.5 accent-primary"
          />
          I confirm I will use fictional documents only.
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            aria-label="Choose fictional file"
            type="file"
            accept="image/png,image/jpeg,application/pdf"
            disabled={!fictional || !!progress}
            onChange={(event) => selectFile(event.target.files?.[0])}
            className="max-w-full text-sm"
          />
          <Button
            variant="outline"
            disabled={!fictional || !!progress}
            onClick={() => void run(true)}
          >
            <FileText /> Try sample report
          </Button>
          <Button disabled={!fictional || !file || !!progress} onClick={() => void run(false)}>
            <ScanText /> Extract text
          </Button>
          <Button variant="ghost" disabled={!file && !progress && !error} onClick={clear}>
            <Trash2 /> Clear document
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          PNG, JPEG or PDF · Up to 8 MB and 5 pages · First extraction may take longer while the
          local model loads.
        </p>
        {file && <p className="break-all text-sm">{file.name}</p>}
        {progress && (
          <p role="status" className="text-sm text-primary">
            {progress}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </section>
      {page && (
        <section className="mt-5 space-y-4 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Review extracted document</h2>
            <span className="rounded-full border px-3 py-1 text-sm">
              {reviewed ? "Reviewed for this session" : "Unverified extraction"}
            </span>
          </div>
          <label className="flex flex-wrap items-center gap-3 text-sm">
            Document type
            <select
              className="rounded-md border bg-background p-2"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as DocumentKind);
                setConfirmed(false);
                setReviewed(false);
              }}
            >
              {kinds.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              Previous page
            </Button>
            <span className="text-sm">
              Page {index + 1} of {pages.length}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={index === pages.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              Next page
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <h3 className="text-sm font-medium">Original document</h3>
              <div className="max-h-[650px] overflow-auto rounded-lg border bg-white">
                <img
                  src={page.preview}
                  alt={`Original document, page ${index + 1}`}
                  className="h-auto w-full object-contain"
                />
              </div>
            </div>
            <div className="min-w-0 space-y-2">
              <label htmlFor="extracted-text" className="text-sm font-medium">
                Extracted text — edit to correct errors
              </label>
              <Textarea
                id="extracted-text"
                value={page.text}
                maxLength={MAX_PAGE_TEXT}
                rows={16}
                onChange={(event) => {
                  setPages((current) =>
                    current.map((value, i) =>
                      i === index ? { ...value, text: event.target.value } : value,
                    ),
                  );
                  setConfirmed(false);
                  setReviewed(false);
                }}
              />
              <p className="text-xs text-muted-foreground">
                Compare every page with its original, especially names, numbers and units. OCR can
                omit or misread text.
              </p>
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => {
                setConfirmed(event.target.checked);
                setReviewed(false);
              }}
              className="mt-0.5 accent-primary"
            />
            I compared all pages and corrected the extracted text against the original.
          </label>
          <Button
            disabled={!reviewReady(pages, confirmed) || reviewed}
            onClick={() => setReviewed(true)}
          >
            Mark reviewed for this session
          </Button>
          {reviewed && (
            <p role="status" className="text-sm text-primary">
              Review complete locally. This is not clinical verification. Nothing has been saved or
              shared.
            </p>
          )}
        </section>
      )}
    </>
  );
}
