# Fictional patient visit workflow

All registration, appointment and queue changes are currently in memory, shared across workspaces in one tab and reset on refresh. The public workspace selector is not authentication. Do not enter real patient details.

## Demonstrate a new visit

1. Patient → Appointments: book a future consultation with Dr. Elena Marsh (the clinical workspace's fictional persona).
2. Patient → Digital Registration: confirm the fictional details for that appointment.
3. Operations → Registration: review and approve that appointment.
4. Operations → Check-in: select its date in **Simulated visit date** and check in. A unique queue token is issued and the visit enters Waiting.
5. Patient → Visit Status: check the token and position in that practitioner's queue. The selected simulated date is shared.
6. Operations → Queue Centre: inspect the waiting list across all practitioners.
7. Clinical → Schedule or Consultations: see Dr. Elena Marsh's selected-date schedule, call the first waiting patient, and complete the consultation.
8. Patient → Visit Status and Management → Patient Flow Analytics: observe the updated visit status and aggregate counts.

The existing seeded visit on the fixed demo day can also be tested. Dr. Marsh already has an active consultation and another waiting patient on that day, so complete the active consultation and serve the earlier arrival before calling Amara.

A registration confirmation is per appointment, not a real patient registration form. Only the existing clinical persona can end consultations in this demo. The queue uses arrival ordering, not clinical triage, does not predict wait time, and is not a real clinical decision system. Other dashboard charts are illustrative. No Supabase writes, real notifications, identity checks or real scheduling are introduced.
