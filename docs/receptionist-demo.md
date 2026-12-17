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

Settings, transcripts and call history are memory-only, shared within one browser tab (reset on refresh).
The current simulation uses an actual timer but no phone calls, no microphone, no speech recognition,
no LLM, no real staff, no patient records and no external services. Never enter real patient information.
Call history and callback requests are demonstration outcomes, not a real staff task queue.
The simulated language switch is triggered by choosing a labelled sample, not automatic speech detection.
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
