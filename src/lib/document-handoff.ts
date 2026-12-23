import {
  documentFileError,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_PAGES,
  MAX_PAGE_TEXT,
  validDocumentSignature,
  type DocumentKind,
} from "./document-review";

// Portable fictional review only. This is not a signed clinical record, a server
// submission or an authenticated identity claim.
const FORMAT = "sevanya-fictional-review-v1";
const KINDS: readonly DocumentKind[] = ["Report", "Prescription", "Discharge summary", "Other"];
export const MAX_HANDOFF_BYTES = 12 * 1024 * 1024;
export const HANDOFF_NAME = "sevanya-fictional-document-review.json";

type Handoff = {
  format: typeof FORMAT;
  kind: DocumentKind;
  mediaType: string;
  original: string;
  reviewedPages: string[];
};

function validPages(pages: unknown): pages is string[] {
  return (
    Array.isArray(pages) &&
    pages.length > 0 &&
    pages.length <= MAX_DOCUMENT_PAGES &&
    pages.every((page) => typeof page === "string" && !!page.trim() && page.length <= MAX_PAGE_TEXT)
  );
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

export function encodeHandoff(
  mediaType: string,
  bytes: Uint8Array,
  kind: DocumentKind,
  reviewedPages: string[],
): string {
  if (
    !KINDS.includes(kind) ||
    !validPages(reviewedPages) ||
    documentFileError({ name: "original", type: mediaType, size: bytes.length }) ||
    !validDocumentSignature(mediaType, bytes)
  ) {
    throw new Error("Invalid fictional review.");
  }
  const payload: Handoff = {
    format: FORMAT,
    kind,
    mediaType,
    original: encodeBase64(bytes),
    reviewedPages,
  };
  const json = JSON.stringify(payload);
  if (new TextEncoder().encode(json).length > MAX_HANDOFF_BYTES)
    throw new Error("Review file is too large.");
  return json;
}

export function decodeHandoff(json: string): {
  original: File;
  kind: DocumentKind;
  pages: string[];
} {
  if (json.length > MAX_HANDOFF_BYTES || new TextEncoder().encode(json).length > MAX_HANDOFF_BYTES)
    throw new Error("Review file is too large.");
  const data: unknown = JSON.parse(json);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Invalid fictional review.");
  const { format, kind, mediaType, original, reviewedPages } = data as Record<string, unknown>;
  if (
    format !== FORMAT ||
    typeof kind !== "string" ||
    !KINDS.includes(kind as DocumentKind) ||
    typeof mediaType !== "string" ||
    !["image/png", "image/jpeg", "application/pdf"].includes(mediaType) ||
    typeof original !== "string" ||
    original.length > 4 * Math.ceil(MAX_DOCUMENT_BYTES / 3) ||
    original.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(original) ||
    !validPages(reviewedPages)
  )
    throw new Error("Invalid fictional review.");
  const binary = atob(original);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const extension =
    mediaType === "application/pdf" ? "pdf" : mediaType === "image/png" ? "png" : "jpg";
  const file = new File([bytes], "fictional-original." + extension, { type: mediaType });
  if (documentFileError(file) || !validDocumentSignature(mediaType, bytes))
    throw new Error("Invalid original document.");
  return { original: file, kind: kind as DocumentKind, pages: reviewedPages };
}

export function downloadLocalReview(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give the browser a chance to start the download before revoking its URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
