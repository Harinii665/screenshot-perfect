# Sevanya receptionist — simulation

This update adds four screens to the existing Sevanya shell:
- Administration → AI Receptionist
- Operations → Call Centre
- Patient → Voice Receptionist
- Management → Call Analytics

## Try it
1. In Administration, set Human first, AI fallback and set the timeout to 25 or 30 seconds. Save demo settings.
2. Open the Operations Call Centre, choose Normal working hours and start a simulated call.
3. Answer as staff before the timer expires to confirm AI does not take over. End the call.
4. Start another call; leave it unanswered until timeout. Try the scripted English, Telugu and Hindi turns.
5. Request staff. Answer the transfer as staff, or wait for it to time out and request a callback.
6. Open Call Analytics to inspect the session counts. Try busy and closed clinic scenarios.

Settings, in-progress calls and transcripts are memory-only, shared within one browser tab (reset on refresh). Finished-call metadata and fixed enquiry labels are retained locally in the browser.
The simulation uses an actual timer and optional browser speech recognition, but no live phone calls,
LLM, real staff or patient records. Browser recognition may send audio to the browser speech service. Never speak or enter real patient information.
Call history and callback requests are demonstration outcomes, not a real staff task queue.
Language switching uses a labelled sample or the chosen input language and Telugu/Devanagari text-script detection. Speech recognition requires choosing a locale; automatic spoken language detection is not implemented.
A real implementation will need server-side routing, authorised call-control webhooks, a voice provider,
authentication, verified staff availability and transfer destinations, privacy and retention controls, and
a real callback workflow. Provider and integration choices are intentionally deferred.

## Validate locally
Run bun run test, bun run build, and bun run dev.
The added Vitest tests exercise timeout, no takeover after human answer, human-only, overflow,
handover and language switching.

## Phase 2: audible demo
Start a call with sound enabled. The browser generates low-volume ring tones during
initial ringing and distinct short hold tones during transfer. The receptionist adds
a spoken greeting when it first answers; if staff do not answer a transfer, it adds
a return-to-AI message. Sample language buttons read each scripted reply aloud when
a compatible browser/system voice exists. Mute sound stops audio; enable it to resume.
Replay last response retries speech after enabling/installing a matching voice.
Some browsers block audio or do not offer Telugu/Hindi voices; text remains functional.
No microphone, live model, real telephone service or persistence is added in this phase.

## Phase 3: microphone and typed requests

Open the local app using http://localhost:<development-port> (not a plain HTTP LAN IP).
Start a fictional call and let the AI answer. Select English, Telugu or Hindi; click
Speak, allow microphone access, and speak one of the displayed fictional phrases.
Final recognised speech is automatically submitted; the response is displayed and read aloud
when a matching voice is available. Click Speak again for another turn. Stop microphone
cancels recognition. If speech is unavailable, use the editable text field or a suggested
phrase and press Send request. Automatic actions apply only to simulated calls.

Supported demo requests: opening hours, staff transfer and callback. Exact phrase
matching (ignoring case and punctuation) intentionally avoids interpreting unknown or
negated requests as actions. Other input receives a limited fallback. No real bookings,
medical advice or LLM responses. Telugu/Hindi recognition and playback depend on browser
and language availability. The speech service may process audio remotely; use fictional
phrases only. Test permission denial, unsupported browsers, microphone stop, ending a call
while listening, staff transfer, timeout, and typing as a fallback.

## Phase 4: handover context and local history

During a simulated staff transfer or callback request, the Operations Call Centre
shows the identified administrative topics, caller languages, current response language,
last caller utterance (in memory only) and next routing step. This is a deterministic
summary, not a live language model or medical assessment.

End a fictional call and refresh. Its outcome, language, fixed enquiry labels and
turn count should remain in history and analytics. The raw transcript, audio, active call
and settings are not restored or stored. Only 50 finished records are retained; clear
them with Clear finished history. Browser data deletion or blocked localStorage can
remove or prevent saving. History is local to this browser origin and is not a shared
database; avoid simultaneous tabs. Use fictional information only.

## Phase 5: clinic-specific configuration

Under Administration → AI Receptionist, edit the fictional clinic name, opening and
closing times, working days, enabled languages, default greeting language and optional
custom greetings (use {clinic} as a placeholder). Save demo settings. At least one day
and language must be selected, and the opening time must be earlier than closing time.
Start a fresh simulated call and ask about opening hours. The greeting and reply use
the settings saved at call start. In-progress calls keep their original configuration.
The optional "Use configured schedule" call scenario compares the schedule with the
browser computer's local clock to choose normal/closed mode; busy and other manual
scenarios remain available. No overnight shifts, time zones, holidays or real clinic
availability integrations are supplied. Configurations reset on refresh.

## Phase 6: guided appointment booking

During AI-connected calls, say "I want to book an appointment" (or choose the displayed
Telugu or Hindi example), or type the phrase. The receptionist opens a fictional booking
form. Choose a demo practitioner, date and available 30-minute slot. For staff, choose
the fictional patient; the patient workspace uses Amara Okafor. Confirm explicitly to
create a Scheduled record and read/display a booking acknowledgement. The new record
is visible from Patient/Operations Appointments and shared dashboard readers in the same
tab. Staff can confirm scheduled appointments; cancellation frees the slot. Conflicts
are checked against existing appointments for both practitioner and patient.

The date window uses the project's fixed synthetic date, not real availability; no
diagnostics scheduling, patient identification, real calendar or phone integration is
implemented. Booking state is in memory and resets on refresh, unlike terminal call
metadata. Real systems need authenticated bookings, server-side concurrency checks
and an actual verified clinic scheduling integration. Use fictional data only.
