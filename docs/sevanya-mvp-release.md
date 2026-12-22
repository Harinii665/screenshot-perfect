# Sevanya — fictional MVP release guide

Sevanya connects administrative communication, patient access and clinical workflows in a single fictional hospital workspace. It is a demonstrable software prototype, not a clinical system approved for real patient data or care. The public demo is separate from the authenticated, database-backed test organisation.

## What the private MVP supports

| Workspace      | Connected workflows                                                                                                                                                                                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Patient        | Sign in through an email-linked invitation; own appointments (booking, confirmation and cancellation); registration status; visit status and saved queue token; completed visit history; doctor-published summaries and follow-up instructions; follow-up bookings; read-only administrative AI assistant; record-derived reminders; account settings. |
| Operations     | Patient directory, registration and verification; appointments; check-in and queue management; follow-up appointments; simulated multilingual call centre with booking and staff handover; saved call outcomes and callback requests.                                                                                                                  |
| Clinical       | Assigned schedule and patients; pre-visit administrative overview and optional ranked highlights; consultation lifecycle; draft and publish clinical documentation; optional clinician-controlled AI note structuring; follow-up appointment records.                                                                                                  |
| Management     | Organisation-level appointment, patient-flow and call analytics based on saved records, without the clinician's private notes.                                                                                                                                                                                                                         |
| Administration | Organisation, users/invitations, role overview, practitioner directory, clinic/scheduling policy overview, patient directory, appointments, call centre and audit log.                                                                                                                                                                                 |

Implemented private sections are independent of public demo previews. Do not describe a public planned section as an implemented private feature.

## Architecture

```mermaid
flowchart TD
  UI[React + TypeScript portal] --> AUTH[Supabase authentication]
  UI --> FN[TanStack Start authenticated server functions]
  AUTH --> FN
  FN --> DB[Supabase PostgreSQL with caller RLS and RPCs]
  FN --> AI[Groq: bounded classification / organization]
  SIM[Browser call simulator] --> VOICE[Code-gated voice API]
  VOICE --> SARVAM[Sarvam STT and TTS]
  VOICE --> AI
  PUBLIC[Public fictional demo] --> DEMO[Separate demo data and browser state]
  DB --> AUDIT[Workflow audit events]
```

Hosting target: Vercel. Browser uses a publishable Supabase key and the signed-in access token. Server functions validate the session, restrict roles and fictional membership, and use the caller-bound Supabase client. Database RLS/RPC enforcement is still essential; app-side checks are additional safeguards, not a replacement. Do not put Groq, Sarvam, demo-code or service-role secrets into browser code, git files, screenshots, or documentation.

Groq is used for bounded administrative intent classification or optional organization of supplied fictional content; model output cannot itself write appointments, clinical notes or patient records. Human confirmation and database validation remain required. Sarvam processes audio in the browser call simulator. Audio and transcript text are not persisted as call records by the application, but voice input is sent to the relevant speech provider; provider handling is not independently audited.

## Local release checks

Use the same Git checkout that will be deployed. Do not rewrite connected main branch history.

```powershell
bun install
bunx tsc --noEmit
bun run test --maxWorkers=2 --testTimeout=20000
bun run build
git status --short
```

The automated suite checks mocked server authorization, validation, stale requests, role navigation, note publication, reminders and conversation/visit workflows. It does not prove the deployed Supabase RLS policies or provider credentials work. The release hardening adds explicit patient and assigned practitioner filters on generic snapshots; doctor patient lists are constrained to the loaded assigned appointments. Published summary responses are checked against the caller's linked records. Code-gated demo APIs enforce byte limits on actual incoming request streams even if Content-Length is absent or inaccurate.

## Short deployment acceptance checklist

Use **fictional records only**. These are deployment checks, not features to implement again. Record pass/fail and date when they are actually completed.

- [ ] Vercel deployment succeeds on the intended Git commit. Confirm existing environment variable names in deployment settings: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, GROQ_API_KEY, SARVAM_API_KEY, SEVANYA_DEMO_CODE. Never disclose values. Check Supabase and Vercel target the same intended test organisation/project.
- [ ] Signed-out portal does not expose private records. Sign in separately as each of the five linked account roles. A patient cannot access another patient's records or clinical/staff/admin actions; another doctor cannot access an unassigned note. Verify a second fictional organisation if available.
- [ ] Register a fictional patient → book a visit for a suitable clinic date → verify registration → check in → issue queue token → mark waiting → start and complete the consultation. Confirm the statuses persist after refresh.
- [ ] Save a private clinical note, preview and publish the patient-facing summary for the completed consultation. Patient sees only published summary/instructions in Visit History (not private note or draft); published note is read-only. Check the corresponding audit events.
- [ ] Book a follow-up; confirm patient appointment, follow-up, notification and management totals reflect the saved record. Patient assistant answers from own records only and refuses requests outside its supported topics.
- [ ] In Call Centre, use typed fictional requests to test opening hours, appointment confirmation and callback; finish and save the call. Voice test in English/Hindi/Telugu when feasible; verify microphone permission, recognition, audible reply and staff handover. Check the management analytics update after the saved call.

## Deliberate MVP boundaries and outstanding validation

- No telephone/PSTN integration, real hospital/EHR integration, prescriptions, diagnostic results, automated clinical decisions, emergency triage, payments, or real patient data.
- Portal reminders are derived from saved records on load/refresh; no email/SMS/push delivery, background notification scheduling, or durable read/unread state.
- Third-party voice and AI requests are fictional-only; consent/regex checks do not guarantee de-identification. In-memory rate limits are best-effort per warm server instance, not distributed quotas.
- No independent deployment penetration test, real-user privacy/compliance review, live multi-session concurrency test, or full verification of the current database migration history was performed in this local review. Registration duplicate checks are advisory; simultaneous requests may still need reconciliation. Clinical-note publication is intentionally immutable in this prototype.
- Live deployment, cross-account RLS testing and actual provider calls remain release acceptance actions. Do not claim real-world healthcare production readiness based on an automated local test count.
