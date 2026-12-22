# Private AI assistance (fictional-record MVP)

For the Vercel-hosted prototype, the project owner chose to reuse the existing
server-side Groq and Sarvam integrations without provisioning the Lovable AI
gateway. No schema, generated client, authentication, scheduling or secret
changes are required. Keep keys in Vercel's production environment variables;
never place secret values in the repository or browser code.

## Supported functions

- **Clinical documentation:** the clinician authors 2–16 short fictional
  non-identifying lines. After acknowledging that the lines will be sent to
  Groq, the clinician can request a suggested structure. The model returns
  section labels and source-line indexes only. All source lines are retained
  verbatim, with a separate preview and explicit apply action. The existing
  save and publication steps remain mandatory. The AI does not write clinical
  findings, diagnoses, prescriptions, patient summaries or follow-up advice.
- **Pre-visit overview:** models rank anonymous registration/appointment-status
  candidates from the authenticated clinician's assigned records. The
  application renders the selected source facts, not generated claims. This
  screen still does not include complete clinical history.
- **Call Centre:** optional AI understanding recognises unfamiliar fictional
  administrative requests in English, Hindi and Telugu, while the existing
  deterministic booking state machine and fixed safe responses retain control.
  The optional browser AI classifier is disabled once a booking has started.
  Contact-like text is not sent to the new classifier. The existing
  code-protected Sarvam cloud speech mode remains available for fictional tests.

These features do not initiate a real phone call, write clinical data directly,
or replace clinical judgement. Never submit real patient data. Text checks
are not a de-identification guarantee. Provider calls can fail or be subject
to quota or charges, and per-instance request limits are only best effort.

## Live acceptance checks

1. Sign in as a doctor and choose an assigned patient in Pre-visit Overview.
   Generate highlights. Confirm each item also exists in the source list.
2. Select an unpublished assigned consultation in Documentation. Enter two
   separate fictional statements and explicitly enable the AI draft assistant.
   Generate a structure, check each original line and section, then optionally
   apply it. Confirm the note has not been saved or published automatically.
3. In Operations Call Centre, start a busy-hours simulated call, enable AI
   understanding and use an unfamiliar admin-only phrase. Verify opening
   hours are drawn from existing settings, or book using the explicit existing
   confirmation flow. Try a standard phrase with AI disabled.
4. Use the pre-existing cloud speech mode if needed to test Hindi and Telugu.
   Do not enter or disclose real contact information.
5. Verify an already-published clinical note cannot be edited or organised.
   Check patient Visit History still exposes only published summaries.

Failure of AI requests must not block manual documentation, appointment
booking, pre-visit facts, or the browser receptionist.

## Read-only patient assistant

The private Patient Portal additionally exposes AI Assistant for active patient memberships in fictional organisations. Seven suggested questions cover the next scheduled/confirmed appointment, next doctor, registration status, active visit status, upcoming booked follow-ups, published consultation summaries, and clinic hours. They work without a model call.

The authenticated server selects the organisation and checks patient role, uses the caller's existing RLS-scoped workspace and independently obtains linked patient IDs using both organisation and profile ID. It then filters appointments and published summaries to those links. The published-summary RPC is the only clinical-text source; private clinician notes are not queried. Results use fixed templates and original published text (never model-generated medical content). A capped or failed appointment snapshot cannot be presented as a definitive next/no appointment.

Optional free text uses a bounded Groq intent classifier only on explicit opt-in, fictional non-identifying questions. The classifier does not see database records, names from records, clinical notes, or summaries. Obvious identifying and out-of-scope text is rejected locally; this is not a complete de-identification guarantee. The server accepts only supported enumerated intents, not generated queries, answers or write operations. Unknown intent and provider failures have safe non-AI alternatives. Conversation display is ephemeral and questions are independent; neither the conversation nor free text is saved by this feature. The MVP is not for real patient data, medical advice, or emergency triage.
