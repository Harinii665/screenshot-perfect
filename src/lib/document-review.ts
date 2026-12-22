export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENT_PAGES = 5;
export const MAX_PAGE_TEXT = 20_000;

export type DocumentKind = "Report" | "Prescription" | "Discharge summary" | "Other";
export type ReviewPage = { preview: string; text: string; method: "OCR" };

export function documentFileError(file: Pick<File, "name" | "type" | "size">): string | null {
  if (!["image/png", "image/jpeg", "application/pdf"].includes(file.type))
    return "Choose a PNG, JPEG or PDF file.";
  if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES)
    return "Choose a non-empty file of up to 8 MB.";
  return null;
}

export function validDocumentSignature(type: string, bytes: Uint8Array): boolean {
  const signatures: Record<string, number[]> = {
    "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
    "image/jpeg": [255, 216, 255],
    "application/pdf": [37, 80, 68, 70, 45],
  };
  const signature = signatures[type];
  return !!signature && signature.every((value, i) => bytes[i] === value);
}

export function reviewReady(pages: readonly ReviewPage[], confirmed: boolean): boolean {
  return (
    confirmed &&
    pages.length > 0 &&
    pages.every((page) => page.text.trim().length > 0 && page.text.length <= MAX_PAGE_TEXT)
  );
}
