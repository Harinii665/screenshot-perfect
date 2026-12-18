/**
 * Sevanya demo data. Everything here is fictional and synthetic.
 * IDs are shared across collections so related screens stay coherent.
 */

export const DEMO_TODAY = "2026-12-17";
export const ORGANISATION = { id: "ORG-001", name: "Northfield Health Network", note: "Fictional organisation" };
export const PERSONA_PATIENT_ID = "PT-20481";
export const PERSONA_PRACTITIONER_ID = "PR-1001";

export const DEPARTMENTS = [
  "General Medicine",
  "Cardiology",
  "Orthopaedics",
  "Paediatrics",
  "Diagnostics & Imaging",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export interface Practitioner {
  id: string;
  name: string;
  department: Department;
  role: string;
}

export const practitioners: Practitioner[] = [
  { id: "PR-1001", name: "Dr. Elena Marsh", department: "General Medicine", role: "General practitioner" },
  { id: "PR-1002", name: "Dr. Samuel Adeyemi", department: "Cardiology", role: "Cardiologist" },
  { id: "PR-1003", name: "Dr. Hana Kobayashi", department: "Orthopaedics", role: "Orthopaedic specialist" },
  { id: "PR-1004", name: "Dr. Miguel Santos", department: "Paediatrics", role: "Paediatrician" },
  { id: "PR-1005", name: "Dr. Freya Lindqvist", department: "General Medicine", role: "General practitioner" },
  { id: "PR-1006", name: "Dr. Arjun Patel", department: "Diagnostics & Imaging", role: "Radiologist" },
];

export type RegistrationStatus = "Complete" | "Pending" | "Not started";

export interface Patient {
  id: string;
  name: string;
  age: number;
  sex: "F" | "M";
  dob: string;
  phone: string;
  email: string;
  primaryPractitionerId: string;
  registration: RegistrationStatus;
  allergies: string[];
  recorded: string[];
  caregiver?: string;
}

export const patients: Patient[] = [
  { id: "PT-20481", name: "Amara Okafor", age: 34, sex: "F", dob: "1992-04-11", phone: "+00 555 0101", email: "amara.okafor@example.org", primaryPractitionerId: "PR-1001", registration: "Complete", allergies: ["Penicillin"], recorded: ["Seasonal asthma (recorded 2019)", "Cardiology referral open"] },
  { id: "PT-20482", name: "Lucas Bergström", age: 58, sex: "M", dob: "1968-08-02", phone: "+00 555 0102", email: "lucas.bergstrom@example.org", primaryPractitionerId: "PR-1001", registration: "Complete", allergies: [], recorded: ["Hypertension (recorded 2015)"] },
  { id: "PT-20483", name: "Mei Tanaka", age: 27, sex: "F", dob: "1999-01-23", phone: "+00 555 0103", email: "mei.tanaka@example.org", primaryPractitionerId: "PR-1001", registration: "Complete", allergies: ["Latex"], recorded: ["No long-term conditions recorded"] },
  { id: "PT-20484", name: "Rafael Monteiro", age: 45, sex: "M", dob: "1981-06-30", phone: "+00 555 0104", email: "rafael.monteiro@example.org", primaryPractitionerId: "PR-1001", registration: "Complete", allergies: [], recorded: ["Type 2 diabetes (recorded 2021)"] },
  { id: "PT-20485", name: "Ingrid Halvorsen", age: 71, sex: "F", dob: "1955-11-14", phone: "+00 555 0105", email: "ingrid.halvorsen@example.org", primaryPractitionerId: "PR-1002", registration: "Complete", allergies: ["Ibuprofen"], recorded: ["Atrial fibrillation (recorded 2020)"], caregiver: "Erik Halvorsen (son, delegated access)" },
  { id: "PT-20486", name: "Kwame Mensah", age: 39, sex: "M", dob: "1987-03-05", phone: "+00 555 0106", email: "kwame.mensah@example.org", primaryPractitionerId: "PR-1001", registration: "Complete", allergies: [], recorded: ["Lower back pain (recorded 2025)"] },
  { id: "PT-20487", name: "Sofia Marchetti", age: 12, sex: "F", dob: "2014-09-19", phone: "+00 555 0107", email: "marchetti.family@example.org", primaryPractitionerId: "PR-1004", registration: "Complete", allergies: ["Peanuts"], recorded: ["Routine paediatric follow-up"], caregiver: "Giulia Marchetti (parent, delegated access)" },
  { id: "PT-20488", name: "Daniel Novak", age: 63, sex: "M", dob: "1963-02-27", phone: "+00 555 0108", email: "daniel.novak@example.org", primaryPractitionerId: "PR-1002", registration: "Pending", allergies: [], recorded: ["Chest imaging requested"] },
  { id: "PT-20489", name: "Leila Haddad", age: 49, sex: "F", dob: "1977-07-08", phone: "+00 555 0109", email: "leila.haddad@example.org", primaryPractitionerId: "PR-1001", registration: "Pending", allergies: [], recorded: ["New patient — no records indexed yet"] },
  { id: "PT-20490", name: "Tomás Rivera", age: 30, sex: "M", dob: "1996-12-01", phone: "+00 555 0110", email: "tomas.rivera@example.org", primaryPractitionerId: "PR-1003", registration: "Not started", allergies: [], recorded: ["Knee injury (recorded 2026)"] },
];

export type AppointmentStatus =
  | "Scheduled"
  | "Confirmed"
  | "Checked in"
  | "Waiting"
  | "In consultation"
  | "Completed"
  | "Cancelled"
  | "No-show";

export interface Appointment {
  id: string;
  patientId: string;
  practitionerId: string;
  date: string;
  time: string;
  type: string;
  status: AppointmentStatus;
  location: string;
  preRegistration?: "Submitted" | "Reviewed";
  queueOrder?: number;
  queueToken?: string;
  waitMins?: number;
}

export const initialAppointments: Appointment[] = [
  { id: "APT-30112", patientId: "PT-20485", practitionerId: "PR-1005", date: DEMO_TODAY, time: "08:00", type: "General consultation", status: "Cancelled", location: "Room 3" },
  { id: "APT-30101", patientId: "PT-20482", practitionerId: "PR-1001", date: DEMO_TODAY, time: "08:30", type: "Blood pressure review", status: "Completed", location: "Room 2" },
  { id: "APT-30110", patientId: "PT-20487", practitionerId: "PR-1004", date: DEMO_TODAY, time: "08:45", type: "Paediatric follow-up", status: "Completed", location: "Room 6" },
  { id: "APT-30102", patientId: "PT-20483", practitionerId: "PR-1001", date: DEMO_TODAY, time: "09:00", type: "General consultation", status: "Completed", location: "Room 2" },
  { id: "APT-30107", patientId: "PT-20485", practitionerId: "PR-1002", date: DEMO_TODAY, time: "09:15", type: "Cardiology review", status: "Waiting", location: "Room 4", queueToken: "C-07", waitMins: 26 },
  { id: "APT-30103", patientId: "PT-20484", practitionerId: "PR-1001", date: DEMO_TODAY, time: "09:30", type: "Diabetes follow-up", status: "In consultation", location: "Room 2", queueToken: "G-11", waitMins: 0 },
  { id: "APT-30108", patientId: "PT-20488", practitionerId: "PR-1002", date: DEMO_TODAY, time: "09:45", type: "Cardiology consultation", status: "Checked in", location: "Room 4", queueToken: "C-08", waitMins: 9 },
  { id: "APT-30104", patientId: "PT-20486", practitionerId: "PR-1001", date: DEMO_TODAY, time: "10:00", type: "Back pain review", status: "Waiting", location: "Room 2", queueToken: "G-12", waitMins: 14 },
  { id: "APT-30109", patientId: "PT-20490", practitionerId: "PR-1003", date: DEMO_TODAY, time: "10:15", type: "Orthopaedic consultation", status: "Confirmed", location: "Room 5" },
  { id: "APT-30105", patientId: "PT-20481", practitionerId: "PR-1001", date: DEMO_TODAY, time: "10:30", type: "Follow-up consultation", status: "Confirmed", location: "Room 2" },
  { id: "APT-30106", patientId: "PT-20489", practitionerId: "PR-1001", date: DEMO_TODAY, time: "11:00", type: "New patient consultation", status: "Scheduled", location: "Room 2" },
  { id: "APT-30111", patientId: "PT-20488", practitionerId: "PR-1006", date: DEMO_TODAY, time: "11:30", type: "Chest imaging", status: "Scheduled", location: "Imaging suite A" },
  { id: "APT-30120", patientId: "PT-20481", practitionerId: "PR-1002", date: "2026-12-22", time: "14:00", type: "Cardiology review", status: "Scheduled", location: "Room 4" },
  { id: "APT-30121", patientId: "PT-20481", practitionerId: "PR-1006", date: "2027-01-08", time: "09:00", type: "Echocardiogram", status: "Scheduled", location: "Imaging suite B" },
  { id: "APT-30090", patientId: "PT-20481", practitionerId: "PR-1001", date: "2026-11-19", time: "10:00", type: "General consultation", status: "Completed", location: "Room 2" },
  { id: "APT-30071", patientId: "PT-20481", practitionerId: "PR-1005", date: "2026-10-02", time: "15:30", type: "Asthma review", status: "Completed", location: "Room 3" },
  { id: "APT-30055", patientId: "PT-20481", practitionerId: "PR-1003", date: "2026-09-10", time: "11:00", type: "Orthopaedic consultation", status: "Cancelled", location: "Room 5" },
];

export interface PatientDocument {
  id: string;
  patientId: string;
  title: string;
  category: "Referral letter" | "Lab report" | "Imaging report" | "Prescription" | "Consent form" | "Discharge summary";
  date: string;
  source: string;
}

export const documents: PatientDocument[] = [
  { id: "DOC-5101", patientId: "PT-20481", title: "Cardiology referral letter", category: "Referral letter", date: "2026-11-19", source: "Dr. Elena Marsh" },
  { id: "DOC-5102", patientId: "PT-20481", title: "Full blood count", category: "Lab report", date: "2026-11-21", source: "Northfield Laboratory (simulated)" },
  { id: "DOC-5103", patientId: "PT-20481", title: "Inhaler prescription", category: "Prescription", date: "2026-10-02", source: "Dr. Freya Lindqvist" },
  { id: "DOC-5104", patientId: "PT-20481", title: "Consent for record sharing", category: "Consent form", date: "2026-09-01", source: "Uploaded by patient" },
  { id: "DOC-5110", patientId: "PT-20484", title: "HbA1c result", category: "Lab report", date: "2026-12-10", source: "Northfield Laboratory (simulated)" },
  { id: "DOC-5111", patientId: "PT-20486", title: "Lumbar spine X-ray report", category: "Imaging report", date: "2026-12-12", source: "Diagnostics & Imaging" },
  { id: "DOC-5112", patientId: "PT-20482", title: "Home blood pressure diary", category: "Discharge summary", date: "2026-12-14", source: "Uploaded by patient" },
  { id: "DOC-5113", patientId: "PT-20485", title: "ECG report", category: "Imaging report", date: "2026-12-09", source: "Cardiology" },
];

export type ReviewStatus = "Awaiting review" | "Reviewed" | "Result pending";

export interface Diagnostic {
  id: string;
  patientId: string;
  test: string;
  ordered: string;
  orderedById: string;
  status: ReviewStatus;
}

export const diagnostics: Diagnostic[] = [
  { id: "DX-7201", patientId: "PT-20481", test: "Full blood count", ordered: "2026-11-19", orderedById: "PR-1001", status: "Awaiting review" },
  { id: "DX-7202", patientId: "PT-20481", test: "Echocardiogram", ordered: "2026-11-19", orderedById: "PR-1002", status: "Result pending" },
  { id: "DX-7203", patientId: "PT-20484", test: "HbA1c", ordered: "2026-12-08", orderedById: "PR-1001", status: "Awaiting review" },
  { id: "DX-7204", patientId: "PT-20486", test: "Lumbar spine X-ray", ordered: "2026-12-11", orderedById: "PR-1001", status: "Awaiting review" },
  { id: "DX-7205", patientId: "PT-20482", test: "Lipid panel", ordered: "2026-12-01", orderedById: "PR-1001", status: "Reviewed" },
  { id: "DX-7206", patientId: "PT-20488", test: "Chest X-ray", ordered: "2026-12-15", orderedById: "PR-1002", status: "Result pending" },
];

export interface FollowUp {
  id: string;
  patientId: string;
  title: string;
  due: string;
  ownerId: string;
  status: "Due" | "Overdue" | "Completed" | "Scheduled";
}

export const followUps: FollowUp[] = [
  { id: "FU-8101", patientId: "PT-20481", title: "Discuss blood test results", due: DEMO_TODAY, ownerId: "PR-1001", status: "Due" },
  { id: "FU-8102", patientId: "PT-20481", title: "Book echocardiogram preparation call", due: "2027-01-05", ownerId: "PR-1002", status: "Scheduled" },
  { id: "FU-8103", patientId: "PT-20484", title: "Diabetes review in 3 months", due: "2027-03-17", ownerId: "PR-1001", status: "Scheduled" },
  { id: "FU-8104", patientId: "PT-20482", title: "Blood pressure diary check", due: "2026-12-10", ownerId: "PR-1001", status: "Overdue" },
  { id: "FU-8105", patientId: "PT-20486", title: "Physiotherapy progress check", due: "2026-12-29", ownerId: "PR-1001", status: "Scheduled" },
  { id: "FU-8106", patientId: "PT-20483", title: "Post-consultation call", due: "2026-12-12", ownerId: "PR-1001", status: "Completed" },
];

export interface Referral {
  id: string;
  patientId: string;
  fromId: string;
  to: Department;
  date: string;
  status: "Sent" | "Accepted" | "Appointment booked" | "Awaiting response";
}

export const referrals: Referral[] = [
  { id: "REF-9101", patientId: "PT-20481", fromId: "PR-1001", to: "Cardiology", date: "2026-11-19", status: "Appointment booked" },
  { id: "REF-9102", patientId: "PT-20486", fromId: "PR-1001", to: "Orthopaedics", date: "2026-12-12", status: "Awaiting response" },
  { id: "REF-9103", patientId: "PT-20488", fromId: "PR-1002", to: "Diagnostics & Imaging", date: "2026-12-15", status: "Accepted" },
];

export interface Task {
  id: string;
  workspace: "clinical" | "operations";
  title: string;
  patientId?: string;
  due: string;
  priority: "High" | "Medium" | "Low";
  status: "Open" | "In progress" | "Done";
}

export const tasks: Task[] = [
  { id: "TSK-4101", workspace: "clinical", title: "Review full blood count", patientId: "PT-20481", due: "Today 10:15", priority: "High", status: "Open" },
  { id: "TSK-4102", workspace: "clinical", title: "Review AI draft visit note", patientId: "PT-20483", due: "Today 12:00", priority: "Medium", status: "Open" },
  { id: "TSK-4103", workspace: "clinical", title: "Sign orthopaedics referral", patientId: "PT-20486", due: "Today 13:00", priority: "Medium", status: "In progress" },
  { id: "TSK-4104", workspace: "clinical", title: "Review HbA1c result", patientId: "PT-20484", due: "Today 15:00", priority: "High", status: "Open" },
  { id: "TSK-4105", workspace: "clinical", title: "Confirm follow-up call completed", patientId: "PT-20482", due: "Tomorrow", priority: "Low", status: "Open" },
  { id: "TSK-4201", workspace: "operations", title: "Complete registration with patient", patientId: "PT-20489", due: "Today 10:45", priority: "High", status: "Open" },
  { id: "TSK-4202", workspace: "operations", title: "Rebook cancelled appointment", patientId: "PT-20485", due: "Today 12:00", priority: "Medium", status: "In progress" },
  { id: "TSK-4203", workspace: "operations", title: "Send imaging preparation instructions", patientId: "PT-20488", due: "Today 11:00", priority: "Medium", status: "Open" },
  { id: "TSK-4204", workspace: "operations", title: "Reply to billing enquiry", due: "Today 16:00", priority: "Low", status: "Open" },
];

export interface AppNotification {
  id: string;
  workspace: "patient" | "clinical" | "operations" | "management" | "admin";
  title: string;
  detail: string;
  time: string;
  unread: boolean;
}

export const notifications: AppNotification[] = [
  { id: "NT-1", workspace: "patient", title: "Appointment today at 10:30", detail: "Follow-up consultation with Dr. Elena Marsh, Room 2.", time: "07:30", unread: true },
  { id: "NT-2", workspace: "patient", title: "Registration complete", detail: "Your digital pre-registration was received.", time: "Yesterday", unread: true },
  { id: "NT-3", workspace: "patient", title: "New document available", detail: "Full blood count report was added to your documents.", time: "21 Nov", unread: true },
  { id: "NT-4", workspace: "patient", title: "Cardiology review booked", detail: "22 Dec 2026 at 14:00 with Dr. Samuel Adeyemi.", time: "20 Nov", unread: false },
  { id: "NT-5", workspace: "clinical", title: "Patient waiting", detail: "Kwame Mensah checked in for the 10:00 appointment.", time: "09:48", unread: true },
  { id: "NT-6", workspace: "clinical", title: "Result ready for review", detail: "HbA1c for Rafael Monteiro (DX-7203).", time: "08:10", unread: true },
  { id: "NT-7", workspace: "clinical", title: "AI draft ready", detail: "Pre-visit summary for Amara Okafor needs your review.", time: "07:55", unread: false },
  { id: "NT-8", workspace: "operations", title: "Waiting time threshold", detail: "Ingrid Halvorsen has waited 26 minutes in Cardiology.", time: "09:41", unread: true },
  { id: "NT-9", workspace: "operations", title: "Registration incomplete", detail: "Leila Haddad arrives at 11:00 with pending registration.", time: "08:30", unread: true },
  { id: "NT-10", workspace: "management", title: "Weekly report ready", detail: "Illustrative operational report for week 50.", time: "Mon", unread: true },
  { id: "NT-11", workspace: "management", title: "Follow-up exceptions rising", detail: "General Medicine has 3 overdue follow-ups.", time: "Tue", unread: false },
  { id: "NT-12", workspace: "admin", title: "Simulated sync finished", detail: "Laboratory connector test run completed (simulation).", time: "06:00", unread: true },
  { id: "NT-13", workspace: "admin", title: "Role updated", detail: "Front desk coordinator role was edited (audit AUD-3304).", time: "Yesterday", unread: false },
];

export interface Enquiry {
  id: string;
  from: string;
  topic: string;
  channel: "Portal message" | "Phone" | "Email";
  received: string;
  status: "New" | "In progress" | "Resolved";
}

export const enquiries: Enquiry[] = [
  { id: "ENQ-6101", from: "Leila Haddad", topic: "What should I bring to my first visit?", channel: "Portal message", received: "08:12", status: "New" },
  { id: "ENQ-6102", from: "Erik Halvorsen", topic: "Rebooking a cancelled appointment", channel: "Phone", received: "08:40", status: "In progress" },
  { id: "ENQ-6103", from: "Daniel Novak", topic: "Imaging preparation instructions", channel: "Email", received: "09:05", status: "New" },
  { id: "ENQ-6104", from: "Mei Tanaka", topic: "Request for visit summary", channel: "Portal message", received: "Yesterday", status: "Resolved" },
];

export interface WorkflowException {
  id: string;
  type: "Long wait" | "Incomplete registration" | "Overdue follow-up" | "Unreviewed result" | "Referral delay";
  detail: string;
  department: Department;
  raised: string;
  severity: "High" | "Medium" | "Low";
  status: "Open" | "Acknowledged" | "Resolved";
}

export const exceptions: WorkflowException[] = [
  { id: "EXC-2101", type: "Long wait", detail: "Ingrid Halvorsen waiting 26 min (threshold 20)", department: "Cardiology", raised: "09:41", severity: "High", status: "Open" },
  { id: "EXC-2102", type: "Incomplete registration", detail: "Leila Haddad — 11:00 appointment, registration pending", department: "General Medicine", raised: "08:30", severity: "Medium", status: "Open" },
  { id: "EXC-2103", type: "Overdue follow-up", detail: "Lucas Bergström — blood pressure diary check (FU-8104)", department: "General Medicine", raised: "11 Dec", severity: "Medium", status: "Acknowledged" },
  { id: "EXC-2104", type: "Unreviewed result", detail: "Amara Okafor — full blood count (DX-7201) unreviewed 26 days", department: "General Medicine", raised: "10 Dec", severity: "High", status: "Open" },
  { id: "EXC-2105", type: "Referral delay", detail: "Kwame Mensah — orthopaedics referral awaiting response", department: "Orthopaedics", raised: "16 Dec", severity: "Low", status: "Open" },
  { id: "EXC-2106", type: "Incomplete registration", detail: "Tomás Rivera — registration not started", department: "Orthopaedics", raised: "07:50", severity: "Low", status: "Resolved" },
];

export interface Integration {
  id: string;
  name: string;
  category: "EHR" | "EMR" | "HMS" | "Laboratory" | "Regional health exchange";
  standard: string;
  state: "Simulated" | "Planned";
  description: string;
  lastRun: string;
}

export const integrations: Integration[] = [
  { id: "INT-01", name: "Electronic Health Record connector", category: "EHR", standard: "HL7 FHIR R4 (planned)", state: "Simulated", description: "Read-only patient record index from an organisation's EHR.", lastRun: "Simulated run · today 06:00" },
  { id: "INT-02", name: "Electronic Medical Record connector", category: "EMR", standard: "HL7 FHIR R4 (planned)", state: "Planned", description: "Encounter and documentation exchange with departmental EMRs.", lastRun: "Not run" },
  { id: "INT-03", name: "Hospital Management System connector", category: "HMS", standard: "HL7 v2 scheduling messages (planned)", state: "Simulated", description: "Appointment, registration and check-in synchronisation.", lastRun: "Simulated run · today 06:00" },
  { id: "INT-04", name: "Laboratory information system", category: "Laboratory", standard: "HL7 v2 results messages (planned)", state: "Simulated", description: "Diagnostic order status and authorised result notifications.", lastRun: "Simulated run · today 06:00" },
  { id: "INT-05", name: "Regional health exchange", category: "Regional health exchange", standard: "To be defined per region", state: "Planned", description: "Cross-organisation record location and document exchange.", lastRun: "Not run" },
];

export interface IntegrationLog {
  id: string;
  integrationId: string;
  time: string;
  event: string;
  result: "Success (simulated)" | "Warning (simulated)" | "Failed (simulated)";
}

export const integrationLogs: IntegrationLog[] = [
  { id: "LOG-9001", integrationId: "INT-01", time: "06:00:02", event: "Patient index refresh — 10 sample records", result: "Success (simulated)" },
  { id: "LOG-9002", integrationId: "INT-03", time: "06:00:05", event: "Appointment sync — 17 sample appointments", result: "Success (simulated)" },
  { id: "LOG-9003", integrationId: "INT-04", time: "06:00:09", event: "Result status poll — 6 sample orders", result: "Warning (simulated)" },
  { id: "LOG-9004", integrationId: "INT-04", time: "06:00:11", event: "Retry result status poll", result: "Success (simulated)" },
  { id: "LOG-9005", integrationId: "INT-03", time: "05:00:04", event: "Appointment sync — sample timeout scenario", result: "Failed (simulated)" },
];

export interface AiDraft {
  id: string;
  patientId: string;
  kind: "Pre-visit summary" | "Documentation draft";
  generated: string;
  points: string[];
}

export const aiDrafts: AiDraft[] = [
  { id: "AI-3101", patientId: "PT-20481", kind: "Pre-visit summary", generated: "Today 07:55", points: ["Reason for visit (patient-stated): follow-up to discuss blood test results.", "Records on file: 4 documents, last visit 19 Nov 2026 with Dr. Elena Marsh.", "Outstanding items: full blood count (DX-7201) awaiting review; echocardiogram result pending.", "Open referral: Cardiology (REF-9101), appointment booked for 22 Dec 2026.", "Recorded allergy: penicillin."] },
  { id: "AI-3102", patientId: "PT-20484", kind: "Pre-visit summary", generated: "Today 07:50", points: ["Reason for visit (patient-stated): routine diabetes follow-up.", "New since last visit: HbA1c result (DX-7203) awaiting review.", "Follow-up scheduled: review in 3 months (FU-8103)."] },
  { id: "AI-3103", patientId: "PT-20483", kind: "Documentation draft", generated: "Today 09:25", points: ["Visit type: general consultation, 09:00, Room 2.", "Draft structure prepared from the consultation template; clinical content left for the clinician to complete.", "Administrative note: patient requested a visit summary via the portal."] },
  { id: "AI-3104", patientId: "PT-20486", kind: "Pre-visit summary", generated: "Today 08:05", points: ["Reason for visit (patient-stated): back pain review.", "New since last visit: lumbar spine X-ray report (DOC-5111) uploaded.", "Open referral: Orthopaedics (REF-9102), awaiting response."] },
];

export interface TimelineEvent {
  patientId: string;
  date: string;
  title: string;
  detail: string;
}

export const patientTimeline: TimelineEvent[] = [
  { patientId: "PT-20481", date: "2026-11-21", title: "Lab report received", detail: "Full blood count added to documents (DOC-5102)." },
  { patientId: "PT-20481", date: "2026-11-19", title: "General consultation", detail: "Seen by Dr. Elena Marsh. Cardiology referral created (REF-9101)." },
  { patientId: "PT-20481", date: "2026-10-02", title: "Asthma review", detail: "Seen by Dr. Freya Lindqvist. Prescription document issued (DOC-5103)." },
  { patientId: "PT-20481", date: "2026-09-10", title: "Appointment cancelled", detail: "Orthopaedic consultation cancelled by patient." },
  { patientId: "PT-20481", date: "2026-09-01", title: "Consent recorded", detail: "Consent for record sharing uploaded by patient." },
  { patientId: "PT-20484", date: "2026-12-10", title: "Lab report received", detail: "HbA1c result added (DOC-5110)." },
  { patientId: "PT-20486", date: "2026-12-12", title: "Imaging report received", detail: "Lumbar spine X-ray report added (DOC-5111). Orthopaedics referral sent." },
  { patientId: "PT-20482", date: "2026-12-14", title: "Document uploaded", detail: "Home blood pressure diary uploaded by patient." },
];

/* ---------- Illustrative analytics (not real performance data) ---------- */

export const weeklyAppointments = [
  { week: "W43", booked: 412, attended: 371, cancelled: 28 },
  { week: "W44", booked: 428, attended: 389, cancelled: 25 },
  { week: "W45", booked: 405, attended: 362, cancelled: 31 },
  { week: "W46", booked: 441, attended: 402, cancelled: 24 },
  { week: "W47", booked: 436, attended: 399, cancelled: 22 },
  { week: "W48", booked: 452, attended: 417, cancelled: 21 },
  { week: "W49", booked: 447, attended: 409, cancelled: 26 },
  { week: "W50", booked: 463, attended: 428, cancelled: 20 },
];

export const waitByDepartment = [
  { department: "General Med.", minutes: 14 },
  { department: "Cardiology", minutes: 22 },
  { department: "Orthopaedics", minutes: 17 },
  { department: "Paediatrics", minutes: 11 },
  { department: "Imaging", minutes: 19 },
];

export const attendanceTrend = weeklyAppointments.map((w) => ({
  week: w.week,
  rate: Math.round((w.attended / w.booked) * 1000) / 10,
}));

export const followUpCompletion = [
  { department: "General Med.", completed: 86, overdue: 14 },
  { department: "Cardiology", completed: 79, overdue: 21 },
  { department: "Orthopaedics", completed: 83, overdue: 17 },
  { department: "Paediatrics", completed: 92, overdue: 8 },
  { department: "Imaging", completed: 88, overdue: 12 },
];

export const hourlyFlow = [
  { hour: "08:00", arrivals: 3, completed: 1 },
  { hour: "09:00", arrivals: 5, completed: 3 },
  { hour: "10:00", arrivals: 4, completed: 0 },
  { hour: "11:00", arrivals: 2, completed: 0 },
];

export const departmentPerformance = [
  { department: "General Medicine", appointments: 182, attendance: "93%", avgWait: "14 min", exceptions: 3 },
  { department: "Cardiology", appointments: 74, attendance: "91%", avgWait: "22 min", exceptions: 1 },
  { department: "Orthopaedics", appointments: 68, attendance: "90%", avgWait: "17 min", exceptions: 2 },
  { department: "Paediatrics", appointments: 81, attendance: "95%", avgWait: "11 min", exceptions: 0 },
  { department: "Diagnostics & Imaging", appointments: 58, attendance: "94%", avgWait: "19 min", exceptions: 0 },
];

export const auditLog = [
  { id: "AUD-3305", actor: "Sam Whitlock", action: "Viewed integration logs", time: "09:12" },
  { id: "AUD-3304", actor: "Sam Whitlock", action: "Edited role: Front desk coordinator", time: "Yesterday 16:40" },
  { id: "AUD-3303", actor: "System (simulated)", action: "Scheduled connector test run", time: "06:00" },
  { id: "AUD-3302", actor: "Priya Raman", action: "Exported illustrative weekly report", time: "Mon 09:02" },
];

export const systemHealth = [
  { name: "Web application", state: "Operational" },
  { name: "Notification service", state: "Not yet implemented" },
  { name: "Document storage", state: "Not yet implemented" },
  { name: "AI assistance service", state: "Not connected (sample content)" },
];

/* ---------- Lookups ---------- */

export function getPatient(id: string | undefined): Patient | undefined {
  return patients.find((p) => p.id === id);
}
export function getPractitioner(id: string | undefined): Practitioner | undefined {
  return practitioners.find((p) => p.id === id);
}
export function patientName(id: string | undefined): string {
  return getPatient(id)?.name ?? "Unknown patient";
}
export function practitionerName(id: string | undefined): string {
  return getPractitioner(id)?.name ?? "Unassigned";
}
export function isUpcoming(a: Appointment): boolean {
  return a.date >= DEMO_TODAY && !["Completed", "Cancelled", "No-show"].includes(a.status);
}
export const ACTIVE_QUEUE: AppointmentStatus[] = ["Checked in", "Waiting", "In consultation"];
