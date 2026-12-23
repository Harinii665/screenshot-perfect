# Sevanya MVP interface refinements

This update uses the existing authenticated workspace data and service calls. No
Supabase migration, new API key, new paid AI service, role change, or new storage
mechanism is required.

## Changes

- Administration: search members by name/email and filter by role and active
  status; search practitioners by name/specialty and filter by active/bookable
  status. Show existing appointment duration and account-link/booking state.
- Roles and permissions: expand each fixed role to see the workspace sections
  actually configured in navigation. This is not a database permission matrix.
- Organisations and scheduling: distinguish read-only organisation information
  from existing booking configuration and practitioner durations.
- Patient directory: show the next upcoming loaded appointment and expand to see
  the patient's other loaded visits, matched by patient ID. Keep the ability to
  book additional visits.
- Existing booking form: warn when a selected clinic-local date already has
  active appointments for that patient. Voice receptionist: mention a loaded
  same-doctor/same-day visit in the confirmation prompt, after identifying the
  patient. These warnings are advisory, not a full database conflict check.
  Existing booking availability checks remain in place; no automatic booking.
- Private call centre: place the enquiry summary before the transcript during
  handover and after the call; display linked callback status independently of
  the original saved call outcome; retain explicit booking classification;
  offer typed entry when fictional identity recognition is unreliable.
- Authentication: distinguish error alerts from success/status messages.
- Public homepage: explicitly label the appointment preview as demo-date data.
- Correct singular appointment counts.

## Not included

Editing organisation/scheduling settings, creating/editing/deactivating
practitioners, changing user roles or active status, and adding persistent
audit events for call/callback actions require appropriately authorised backend
operations. No simulated updates or audit events are introduced. OCR remains the
existing local fictional workflow, not database-backed document sharing.
