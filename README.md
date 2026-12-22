# Sevanya — AI-Enabled Connected Healthcare Platform

**Connecting care. Simplifying journeys.**

Sevanya is a health-tech MVP designed to simplify patient journeys, reduce administrative workload and connect healthcare workflows through a unified digital platform.

It combines appointment management, multilingual AI reception, patient registration, clinical workflow assistance and operational analytics.

**Live Demo:** [sevanya.vercel.app](https://sevanya.vercel.app)

## Problem Statement

Healthcare workflows often involve disconnected systems, manual coordination, repetitive administrative tasks and limited visibility into a patient's journey.

Sevanya explores how these workflows can be connected, from the initial appointment enquiry to post-consultation follow-up.

## Key Features

### Multilingual AI Receptionist
- English, Hindi and Telugu support
- Speech recognition and voice responses
- Conversational appointment booking
- New patient registration
- Staff handover and callback management
- Call history and outcome tracking

### Patient Portal
- Appointment booking and management
- Registration and visit status
- Digital queue tokens
- Visit history and consultation summaries
- Follow-up appointments
- AI-powered administrative assistant
- In-portal reminders and notifications

### Clinical Workspace
- Assigned patient records and schedules
- AI-assisted pre-visit overview
- Consultation workflow management
- Private clinical documentation
- AI-assisted note organization
- Clinician-approved patient summaries

### Operations Workspace
- Patient registration and verification
- Appointment scheduling
- Check-in and queue management
- Call centre and enquiries
- Follow-up coordination

### Management Console
- Appointment analytics
- Patient flow analytics
- Call analytics
- Operational performance indicators

### Administration Console
- Organization management
- User invitations and role assignments
- Practitioner management
- Scheduling policies
- Audit logs

## Patient Journey

```mermaid
flowchart TD
    A[AI Receptionist or Patient Portal] --> B[Patient Registration]
    B --> C[Appointment Booking]
    C --> D[Patient Check-in]
    D --> E[Queue Management]
    E --> F[Pre-visit Overview]
    F --> G[Consultation]
    G --> H[Clinical Documentation]
    H --> I[Published Consultation Summary]
    I --> J[Follow-up and Reminders]
```

## Technical Architecture

```mermaid
flowchart TD
    U[Patient and Staff Workspaces] --> F[React and TypeScript]
    F --> S[TanStack Start Server]
    S --> A[Supabase Authentication]
    S --> D[PostgreSQL Database]
    S --> G[Groq LLM]
    S --> V[Sarvam AI Speech Services]
    D --> R[Row-Level Security and RPCs]
    D --> L[Audit Logs]
```

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Application Framework | TanStack Start and Router |
| Backend | Server Functions |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| AI | Groq |
| Speech Recognition | Sarvam AI |
| Text-to-Speech | Sarvam AI |
| Testing | Vitest |
| Deployment | Vercel |
| Version Control | Git, GitHub |

## Security and Privacy

- Role-based access controls
- Organization-level data isolation
- Supabase Row-Level Security
- Authenticated server-side operations
- Invitation-based account access
- Separation of private clinical notes and patient-facing summaries
- Server-side AI credentials
- Human review before clinical summary publication
- Workflow audit logging

## Getting Started

```bash
git clone https://github.com/Harinii665/screenshot-perfect.git
cd screenshot-perfect
bun install
bun run dev
```

Configure the required Supabase, Groq and Sarvam
environment variables on the server.

## Testing

```bash
bun run test
bun run build
```

The latest local verification completed successfully with
395 automated tests across 36 test files, TypeScript checks
and a production build.

## Future Development

- Live telephone network integration
- Electronic health record interoperability
- Prescriptions and diagnostic results
- Secure patient messaging
- SMS and WhatsApp notifications
- Advanced healthcare operational analytics

## Project Status

Sevanya is a functional health-tech MVP intended for
demonstration using fictional patient records.

The voice receptionist currently supports browser-based
simulated calls. The platform is not intended for real patient
care or autonomous medical decision-making.
