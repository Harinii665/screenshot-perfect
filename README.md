# Sevanya

**Connecting care. Simplifying journeys.**

Sevanya is a health-tech product prototype for connecting patient experiences, administrative communication and healthcare workflows. It is designed to complement existing hospital and clinical systems rather than replace them.

> Development demo: use fictional data only. This prototype currently has no real authentication, clinical decision support, live telephone integration or persistent healthcare database. Sevanya is a provisional product name pending formal trademark clearance.

## Product scope

Seven planned modules cover patient communication, access and appointments, healthcare information, care coordination, clinical workflow assistance, operational analytics and interoperability.

The application includes five demo workspaces: Patient, Clinical, Operations, Management and Administration. Many sections are explicitly marked as planned.

## Receptionist prototype

The receptionist simulator supports configurable human-first call routing (5–60 seconds), AI-first and human-only modes, overflow and after-hours scenarios, simulated staff handover and callback requests, multilingual scripted conversations and session call analytics.

Browser-generated ring and hold sounds, TTS and optional browser speech recognition are available, subject to browser permissions, speech services and voice availability. Spoken fictional requests are submitted automatically to a limited, rule-based demo; typed requests can be submitted manually. There is no live AI model or telephony in this version. Speech recognition may send audio to the browser speech service; never use real patient information.

Clinic administrators can set a fictional name, working days and daytime hours, enabled/default languages and optional custom greetings. These settings apply to new simulated calls in the current browser session.

Fictional appointment booking now shares the existing demo appointment store across Patient, Operations and Clinical views. Spoken or typed booking requests open a confirmation form; no real appointment or external calendar is created. Appointments reset on refresh.

See [receptionist demo guide](docs/receptionist-demo.md) for test scenarios and limitations. The active call, transcript and clinic settings reset on refresh; up to 50 finished fictional call metadata records and fixed enquiry summaries survive in browser storage. No audio or transcript is persisted.

## Technology

React, TypeScript, TanStack Start / Router, Vite, Tailwind CSS, shadcn/ui and Vitest. Supabase, authenticated workflows and real voice AI are planned.

## Local development

Install Node.js, Git and Bun, then from the cloned repository:

```sh
bun install
bun run dev
```

To validate changes:

```sh
bun run test
bun run build
```

The project was initially generated with Lovable and is under iterative local development. Preserve Git history and review changes before pushing to the connected branch.

## Safety and privacy

Demonstration only. Do not use real patient information, medical records or credentials. The planned voice assistant is for administrative enquiries and coordination, not diagnosis or treatment advice.
