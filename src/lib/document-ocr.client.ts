import type { Worker } from "tesseract.js";
import workerUrl from "tesseract.js/dist/worker.min.js?url";
import coreUrl from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import englishUrl from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  documentFileError,
  MAX_DOCUMENT_PAGES,
  MAX_PAGE_TEXT,
  validDocumentSignature,
  type ReviewPage,
} from "./document-review";

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException("Document cleared", "AbortError"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

function canvasFor(width: number, height: number) {
  const scale = Math.min(
    1,
    2500 / Math.max(width, height),
    Math.sqrt(4_000_000 / (width * height)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context, scale };
}

export async function fictionalSample(): Promise<File> {
  const { canvas, context } = canvasFor(1240, 850);
  context.fillStyle = "#172b36";
  context.font = "bold 42px Arial";
  context.fillText("Northfield Hospital", 65, 90);
  context.font = "28px Arial";
  context.fillText("FICTIONAL TEST DOCUMENT - NOT FOR MEDICAL USE", 65, 150);
  context.strokeStyle = "#29766e";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(65, 180);
  context.lineTo(1175, 180);
  context.stroke();
  const lines = [
    "Document type: Laboratory report",
    "Patient: Maya Demo (fictional)",
    "Sample report date: 22 December 2026",
    "Haemoglobin: 12.8 g/dL",
    "Platelets: 250,000 / uL",
    "For document workflow testing only.",
  ];
  context.font = "35px Arial";
  lines.forEach((line, i) => context.fillText(line, 65, 265 + i * 85));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Sample could not be rendered");
  return new File([blob], "fictional-laboratory-report.png", { type: "image/png" });
}

export async function extractDocument(
  file: File,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<ReviewPage[]> {
  const invalid = documentFileError(file);
  if (invalid) throw new Error(invalid);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validDocumentSignature(file.type, bytes))
    throw new Error("File format does not match its type.");
  signal.throwIfAborted();
  let worker: Worker | undefined;
  const stopWorker = async () => {
    const current = worker;
    worker = undefined;
    if (current) await current.terminate().catch(() => {});
  };
  const abortWorker = () => {
    void stopWorker();
  };
  signal.addEventListener("abort", abortWorker, { once: true });
  const pages: ReviewPage[] = [];
  const recognize = async (canvas: HTMLCanvasElement) => {
    signal.throwIfAborted();
    if (!worker) {
      onProgress("Loading the local English OCR engine…");
      const { createWorker, OEM } = await import("tesseract.js");
      // Tesseract appends /eng.traineddata.gz to langPath. Keep that suffix
      // in a query parameter, so the request resolves to Vite's local,
      // content-hashed language asset rather than an external model CDN.
      const model = new URL(englishUrl, window.location.href);
      if (model.origin !== window.location.origin) throw new Error("Unexpected OCR model origin");
      model.searchParams.set("ocr-language", "");
      signal.throwIfAborted();
      worker = await createWorker("eng", OEM.LSTM_ONLY, {
        langPath: model.href,
        workerPath: workerUrl,
        corePath: coreUrl,
        workerBlobURL: false,
        cacheMethod: "none",
        logger: (event) => {
          if (!signal.aborted && event.status === "recognizing text")
            onProgress(`Recognising text… ${Math.round(event.progress * 100)}%`);
        },
      });
    }
    signal.throwIfAborted();
    const result = await abortable(worker.recognize(canvas), signal);
    const text = result.data.text;
    signal.throwIfAborted();
    if (text.length > MAX_PAGE_TEXT) throw new Error("Page text exceeds the review limit.");
    pages.push({ preview: canvas.toDataURL("image/png"), text: text.trim(), method: "OCR" });
  };
  try {
    if (file.type === "application/pdf") {
      onProgress("Reading PDF…");
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const task = pdfjs.getDocument({
        data: bytes,
        useWasm: false,
        useSystemFonts: true,
        enableXfa: false,
      });
      const stopPdf = () => {
        void task.destroy().catch(() => {});
      };
      signal.addEventListener("abort", stopPdf, { once: true });
      try {
        const pdf = await task.promise;
        signal.throwIfAborted();
        if (pdf.numPages < 1 || pdf.numPages > MAX_DOCUMENT_PAGES)
          throw new Error("Choose a PDF with at most 5 pages.");
        for (let index = 1; index <= pdf.numPages; index++) {
          signal.throwIfAborted();
          onProgress(`Reading page ${index} of ${pdf.numPages}…`);
          const page = await pdf.getPage(index);
          const original = page.getViewport({ scale: 2 });
          const { canvas, scale } = canvasFor(original.width, original.height);
          await page.render({
            canvas,
            viewport: page.getViewport({ scale: 2 * scale }),
            annotationMode: pdfjs.AnnotationMode.DISABLE,
          }).promise;
          // OCR the rendered page, including image-only and mixed-content PDFs.
          await recognize(canvas);
          page.cleanup();
          canvas.width = canvas.height = 0;
        }
      } finally {
        signal.removeEventListener("abort", stopPdf);
        await task.destroy().catch(() => {});
      }
    } else {
      const bitmap = await createImageBitmap(file);
      try {
        signal.throwIfAborted();
        if (bitmap.width * bitmap.height > 30_000_000)
          throw new Error("Image exceeds the supported resolution.");
        const { canvas, context } = canvasFor(bitmap.width, bitmap.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        await recognize(canvas);
        canvas.width = canvas.height = 0;
      } finally {
        bitmap.close();
      }
    }
    return pages;
  } finally {
    signal.removeEventListener("abort", abortWorker);
    await stopWorker();
  }
}
