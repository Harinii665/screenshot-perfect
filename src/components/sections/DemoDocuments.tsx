import { ShareFile } from "./ChartFiles";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Download, FileText, ScanText, Trash2, Upload, LoaderCircle } from "lucide-react";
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

import {
  decodeHandoff,
  downloadLocalReview,
  encodeHandoff,
  HANDOFF_NAME,
  MAX_HANDOFF_BYTES,
} from "@/lib/document-handoff";

const loadEngine = createClientOnlyFn(() => import("@/lib/document-ocr.client"));

const kinds: DocumentKind[] = ["Report", "Prescription", "Discharge summary", "Other"];
export function DemoDocuments({
  mode = "demo",
  workspace,
}: {
  workspace?: import("@/lib/portal-types").PortalWorkspace;
  mode?: "demo" | "patient" | "clinician";
} = {}) {
  const localPortal = mode !== "demo";
  const clinician = mode === "clinician";
  const [fictional, setFictional] = useState(false);
  const [file, setFile] = useState<File>();
  const [pages, setPages] = useState<ReviewPage[]>([]);
  const [index, setIndex] = useState(0);
  const [kind, setKind] = useState<DocumentKind>("Report");
  const [confirmed, setConfirmed] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [importedPages, setImportedPages] = useState<string[]>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const revision = useRef(0);
  const active = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      revision.current++;
    },
    [],
  );

  const invalidateReview = () => {
    revision.current++;
    setConfirmed(false);
    setReviewed(false);
    setExporting(false);
    setExportError("");
  };

  const clear = () => {
    active.current?.abort();
    active.current = null;
    setFile(undefined);
    setKind("Report");
    setPages([]);
    setIndex(0);
    invalidateReview();
    setImportedPages(undefined);
    setProgress("");
    setError("");
    if (input.current) input.current.value = "";
  };
  const selectFile = (selected?: File) => {
    if (!selected || !fictional) return;
    clear();
    const invalid = documentFileError(selected);
    if (invalid) {
      setError(invalid);
      return;
    }
    setFile(selected);
  };
  const run = async (sample: boolean, reviewFile?: File) => {
    if (!fictional || active.current || (!sample && !file && !reviewFile)) return;
    if (reviewFile && !clinician) return;
    const controller = new AbortController();
    active.current = controller;
    setPages([]);
    setIndex(0);
    invalidateReview();
    setImportedPages(undefined);
    setError("");
    setProgress(reviewFile ? "Opening fictional review file…" : "Preparing document…");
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
      let handoff: ReturnType<typeof decodeHandoff> | undefined;
      if (reviewFile) {
        setFile(undefined);
        if (!reviewFile.size || reviewFile.size > MAX_HANDOFF_BYTES)
          throw new Error("Invalid review size");
        handoff = decodeHandoff(await reviewFile.text());
        if (controller.signal.aborted) return;
      }
      const engine = await loadEngine();
      const selected = handoff?.original ?? (sample ? await engine.fictionalSample() : file!);
      if (controller.signal.aborted) return;
      if (sample) setKind("Report");
      setFile(selected);
      const result = await engine.extractDocument(selected, controller.signal, (message) => {
        if (active.current === controller && !controller.signal.aborted) setProgress(message);
      });
      if (active.current === controller && !controller.signal.aborted) {
        if (handoff) {
          if (handoff.pages.length !== result.length) throw new Error("Page count mismatch");
          setKind(handoff.kind);
          setImportedPages(handoff.pages);
          setPages(result.map((item, index) => ({ ...item, text: handoff!.pages[index]! })));
        } else setPages(result);
      }
    } catch {
      if (active.current === controller && !controller.signal.aborted)
        setError(
          reviewFile
            ? "Could not open this review file. Choose a valid Sevanya fictional review file with its original document."
            : "Could not extract this document. Use a clear PNG, JPEG or PDF of up to five pages and 8 MB.",
        );
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setProgress("");
      }
    }
  };
  const exportPatientReview = async () => {
    if (
      mode !== "patient" ||
      !fictional ||
      !file ||
      !reviewed ||
      exporting ||
      !reviewReady(pages, confirmed)
    )
      return;
    const current = revision.current;
    setExporting(true);
    setExportError("");
    try {
      const payload = encodeHandoff(
        file.type,
        new Uint8Array(await file.arrayBuffer()),
        kind,
        pages.map((value) => value.text),
      );
      if (current !== revision.current) return;
      downloadLocalReview(payload, HANDOFF_NAME, "application/json");
    } catch {
      if (current === revision.current)
        setExportError("Could not create the review file. Try a smaller original document.");
    } finally {
      if (current === revision.current) setExporting(false);
    }
  };
  const exportClinicianReview = () => {
    if (!clinician || !fictional || !reviewed || !reviewReady(pages, confirmed)) return;
    const content = [
      "SEVANYA — FICTIONAL LOCAL CLINICIAN REVIEW",
      "Not a signed clinical record. Not saved or published to the portal.",
      "Document type: " + kind,
      ...pages.map((item, index) => "Page " + (index + 1) + "\n" + item.text),
    ].join("\n\n");
    try {
      downloadLocalReview(content, "sevanya-fictional-clinician-review.txt", "text/plain");
    } catch {
      setExportError("Could not download the reviewed text.");
    }
  };
  const page = pages[index];
  return (
    <>
      {!localPortal && (
        <PageHeader
          title="Documents"
          description="Extract and review text from fictional medical documents."
        />
      )}
      <div className="mb-5 rounded-lg border border-warning/30 bg-warning/5 p-4 text-sm">
        {workspace ? (
          <p>
            <strong>Local fictional document workflow.</strong> OCR runs locally. Only Share
            reviewed document uploads the original and corrected text. Use fictional records only.
            Downloaded files are unencrypted.
          </p>
        ) : localPortal ? (
          <>
            <strong>Local fictional document workflow.</strong> OCR and review happen in this
            browser. Nothing is uploaded or saved to the portal, and no document is linked to a
            patient record.
            {clinician
              ? " Import a fictional review file received separately, or extract text from a document. Review files are not authenticated clinical records."
              : " After reviewing, download a review file containing the original document and corrected text to pass to the clinician manually. It is not encrypted. Use fictional documents only."}
          </>
        ) : (
          <>
            <strong>Local document demo only.</strong> Use fictional files only. English printed
            text is supported. Files and extracted text are processed in this browser session, not
            uploaded, shared with staff, or saved to the database.
          </>
        )}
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
          <Button
            type="button"
            size="lg"
            className="w-full sm:w-auto"
            disabled={!fictional || !!progress}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" /> Choose File
          </Button>
          <input
            ref={input}
            aria-label="Choose fictional file"
            type="file"
            accept="image/png,image/jpeg,application/pdf"
            disabled={!fictional || !!progress}
            onChange={(event) => selectFile(event.target.files?.[0])}
            hidden
          />
          <Button
            variant="outline"
            disabled={!fictional || !!progress}
            onClick={() => void run(true)}
          >
            <FileText /> Try sample report
          </Button>
          <Button
            disabled={!fictional || !file || !!progress || pages.length > 0}
            onClick={() => void run(false)}
          >
            <ScanText /> Extract text
          </Button>
          <Button variant="ghost" disabled={!file && !progress && !error} onClick={clear}>
            <Trash2 /> Clear document
          </Button>
        </div>
        {clinician && (
          <div className="rounded-lg border bg-muted/30 p-3">
            <label className="block text-sm font-medium" htmlFor="patient-review-file">
              Import a fictional patient review file
            </label>
            <input
              id="patient-review-file"
              type="file"
              accept=".json,application/json"
              className="mt-2 w-full min-w-0 text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:bg-primary file:px-4 file:py-2 file:text-primary-foreground"
              disabled={!fictional || !!progress}
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = "";
                if (selected && fictional) {
                  clear();
                  void run(false, selected);
                }
              }}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Uses the original document included in the review file to reopen its pages locally.
            </p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          PNG, JPEG or PDF · Up to 8 MB and 5 pages · First extraction may take longer while the
          local model loads.
        </p>
        {file && (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="break-all font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground">
              {Math.ceil(file.size / 1024)} KiB · {file.type}
            </p>
            {!progress && !pages.length && !error && (
              <p className="mt-2 text-primary">Ready. Select Extract text to begin.</p>
            )}
          </div>
        )}
        {!fictional && (
          <p className="text-sm text-muted-foreground">
            Confirm fictional use above to enable file selection.
          </p>
        )}
        {progress && (
          <p role="status" className="flex items-center gap-2 text-sm text-primary">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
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
              {reviewed
                ? clinician
                  ? "Clinician review complete (local)"
                  : "Reviewed for this session"
                : importedPages
                  ? "Imported — review required"
                  : "Unverified extraction"}
            </span>
          </div>
          {importedPages && (
            <p className="rounded-md border p-3 text-sm text-muted-foreground">
              Imported patient-reviewed text. Check the original independently; the file is not
              proof of the patient's identity or the accuracy of their review.
            </p>
          )}
          <label className="flex flex-wrap items-center gap-3 text-sm">
            Document type
            <select
              className="rounded-md border bg-background p-2"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as DocumentKind);
                invalidateReview();
              }}
            >
              {kinds.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              Previous page
            </Button>
            <span className="text-sm" aria-live="polite">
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
            {pages.length > 1 && (
              <label className="text-sm">
                Jump to page{" "}
                <select
                  className="rounded-md border bg-background p-2"
                  value={index}
                  onChange={(e) => setIndex(Number(e.target.value))}
                >
                  {pages.map((item, i) => (
                    <option key={i} value={i}>
                      {i + 1}
                      {!item.text.trim() ? " · Empty" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
                {importedPages
                  ? "Patient-reviewed text — edit to correct errors"
                  : "Extracted text — edit to correct errors"}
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
                  invalidateReview();
                }}
              />
              {importedPages && (
                <details className="rounded-md border p-2 text-sm">
                  <summary className="cursor-pointer">Original imported text</summary>
                  <p className="mt-2 whitespace-pre-wrap break-words">{importedPages[index]}</p>
                </details>
              )}
              <p className="text-xs text-muted-foreground">
                Compare every page with its original, especially names, numbers and units. OCR can
                omit or misread text.
              </p>
            </div>
          </div>
          {!reviewReady(pages, true) && (
            <p role="alert" className="text-sm text-destructive">
              Add or correct text on page{" "}
              {pages.findIndex((item) => !item.text.trim() || item.text.length > MAX_PAGE_TEXT) + 1}{" "}
              before finishing.
            </p>
          )}
          {localPortal && !reviewed && (
            <p className="rounded-lg bg-muted p-3 text-sm">
              After comparing every page, confirm below and finish your review to unlock{" "}
              {clinician ? "a text download" : "the JSON file for your clinician"}. Changing the
              text or type resets confirmation.
            </p>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => {
                invalidateReview();
                setConfirmed(event.target.checked);
              }}
              className="mt-0.5 accent-primary"
            />
            I compared all pages and corrected the extracted text against the original.
          </label>
          <Button
            className="h-auto max-w-full whitespace-normal py-3"
            disabled={!reviewReady(pages, confirmed) || reviewed}
            onClick={() => setReviewed(true)}
          >
            {clinician ? "Complete clinician review locally" : "Mark reviewed for this session"}
          </Button>
          {reviewed && workspace && file && (
            <ShareFile
              w={workspace}
              file={file}
              kind={kind}
              pages={pages.map((p) => p.text)}
              onShared={() => {}}
            />
          )}
          {reviewed && (
            <div className="space-y-3">
              <p role="status" className="text-sm text-primary">
                {clinician
                  ? "Clinician review complete locally. Nothing has been published or saved to the patient's record."
                  : workspace
                    ? "Local review complete. Only a clinician can record clinical review."
                    : "Review complete locally. This is not clinical verification. Nothing has been saved or shared."}
              </p>
              {mode === "patient" && (
                <div className="space-y-2">
                  <Button
                    className="h-auto max-w-full whitespace-normal py-3"
                    disabled={exporting}
                    onClick={() => void exportPatientReview()}
                  >
                    <Download />{" "}
                    {exporting ? "Preparing review file…" : "Download review file for clinician"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Downloading creates an unencrypted file with the original and your corrected
                    text. Share it manually for this fictional test only. The portal does not send
                    it.
                  </p>
                </div>
              )}
              {clinician && (
                <Button
                  className="h-auto max-w-full whitespace-normal py-3"
                  onClick={exportClinicianReview}
                >
                  <Download /> Download locally reviewed text
                </Button>
              )}
              {exportError && (
                <p role="alert" className="text-sm text-destructive">
                  {exportError}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}
