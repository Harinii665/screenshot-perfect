# Fictional document review demo

Open the public Patient Portal → Documents, confirm fictional data only, then
choose **Try sample report** or select a fictional PNG, JPEG or PDF. The sample
is generated as an image in the browser; its text is recognised by OCR, not
filled with a prewritten transcript.

- Tesseract.js and its English data are bundled with the app. The initial model
  and worker downloads are static assets served by Sevanya, not API calls.
- PDF.js rasterises up to five pages for OCR, including scans. Review the
  rasterised page next to its editable text. PDF rendering and resizing can
  omit or blur details; a reviewer must compare all pages with the source.
- Supported file types and signatures are checked; maximum file size is 8 MB.
  Processing is in browser memory. Clear removes the working document and
  ignores delayed results. Closing or refreshing loses the session.
- Users manually classify the document and confirm they have corrected all
  pages. Changes invalidate that confirmation. This is not clinical approval.
- No document data is sent to Groq or Sarvam. No storage bucket, database
  migration, clinical sharing, audit trail or signed-in document access has
  been added. Do not upload real patient documents.
- English printed text only. Recognition may be wrong or incomplete.
  No diagnosis, prescribing or medical interpretation.

## Deployment

Run `bun install --frozen-lockfile`, `bun run test` and `bun run build`.
The PDF.js package requires Node 22.13+ or 24+. Use a compatible Node version
for Vercel builds. The OCR assets are lazy loaded only when extraction is
requested; the first run downloads the local model files.

## Later authenticated implementation

Use Lovable for schema and private Storage changes. Add role-scoped RPCs,
organisation and patient linkage, private object access, verified review
state and audit metadata. Connect each role only after access-control and
live end-to-end tests. Keep AI classification separate from verified clinical
information, and do not send real patient documents to an AI service.
