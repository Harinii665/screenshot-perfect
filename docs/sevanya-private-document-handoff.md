# Private workspace local document handoff (fictional MVP)

No Supabase schema, storage, RPC, dependency or deployment setting changes are part of this feature.
The existing public demo retains its local document review behavior.

1. Sign in as a patient and open **Medical Documents**.
2. Confirm fictional-only use, choose a document (or try the built-in sample), extract English printed text and compare every page against the original.
3. Mark the review complete and download the fictional review file. It contains the original bytes and the reviewed text, not a signed patient identity, database record or actual clinical verification.
4. Manually make that JSON file available to the test clinician. Sign in as the doctor (a different browser session works), open **Document Review**, confirm fictional-only use and import the file.
5. The browser reopens the embedded original through the same OCR engine, checks the page count, presents the imported reviewed text and allows corrections. Complete the independent local review and optionally download the reviewed text.
6. Editing the text/type or withdrawing confirmation invalidates review. Clearing the document or leaving the section discards in-memory data; already downloaded files remain on disk.

The handoff is an unencrypted local file, not authenticated patient-to-doctor messaging. It is not transmitted automatically, linked to a patient record, saved to the database, or added to audit logs. Never use real patient documents. An imported review is untrusted input and does not prove identity or attestation. Role-specific navigation merely controls access to the local tool, not to the contents of manually transferred files.

Original file limits: PNG/JPEG/PDF, 8 MiB, at most five pages. The portable JSON file is limited to 12 MiB and contains at most five reviewed texts of 20,000 characters each. The file must pass format, type, signature, size and page count checks. No new paid API.
