import {
  Activity, Bell, BellRing, BookOpen, Bot, Building2, CalendarCheck, CalendarCog, CalendarDays,
  ChartColumn, ChartLine, ClipboardCheck, ClipboardList, FileChartColumn, FileText, FlaskConical,
  FolderHeart, Gauge, HeartPulse, History, LayoutDashboard, ListOrdered, ListTodo, Megaphone,
  MessageSquare, MessagesSquare, Microscope, Network, NotebookPen, PhoneCall, Pill, Plug, ScrollText,
  Settings, Share2, ShieldCheck, Sparkles, Stethoscope, TriangleAlert, UserCheck, UserCog,
  UserRound, Users, Waypoints, Workflow, type LucideIcon,
} from "lucide-react";

export type ModuleId = "M1" | "M2" | "M3" | "M4" | "M5" | "M6" | "M7";

export interface ProductModule {
  id: ModuleId;
  name: string;
  icon: LucideIcon;
  features: string[];
}

export const MODULES: ProductModule[] = [
  { id: "M1", name: "Patient Communication and Engagement", icon: MessagesSquare, features: ["Patient enquiry management", "Intelligent administrative FAQ assistance", "Automated notifications and reminders", "Secure patient communication", "Multilingual AI receptionist and hybrid call routing"] },
  { id: "M2", name: "Patient Access and Appointments", icon: CalendarCheck, features: ["Appointment scheduling and management", "Digital pre-registration", "Patient check-in", "Queue and waiting status management"] },
  { id: "M3", name: "Healthcare Information Management", icon: FolderHeart, features: ["Connected patient record index", "Healthcare document upload and organisation", "Authorised prescription and document sharing", "Delegated caregiver access"] },
  { id: "M4", name: "Care Coordination and Continuity", icon: Waypoints, features: ["Follow-up coordination", "Referral management and tracking", "Diagnostic activity and review tracking", "Authorised diagnostic result notifications"] },
  { id: "M5", name: "Clinical Workflow Assistance", icon: Sparkles, features: ["AI-assisted pre-visit patient summaries", "AI-assisted clinical documentation drafts", "Administrative documentation templates"] },
  { id: "M6", name: "Analytics and Operational Intelligence", icon: ChartColumn, features: ["Appointment and waiting-time analytics", "Workflow and follow-up exception dashboard", "Operational performance reporting"] },
  { id: "M7", name: "Integration and Interoperability", icon: Network, features: ["EMR, EHR and HMS connectivity", "Diagnostic systems and regional health exchange connectivity"] },
];

export function getModule(id: ModuleId): ProductModule | undefined {
  return MODULES.find((m) => m.id === id);
}

export interface NavItem {
  /** Empty slug is the workspace dashboard. */
  slug: string;
  label: string;
  icon: LucideIcon;
  module: ModuleId;
  summary: string;
  /** True when a working demo screen exists; false means a labelled placeholder. */
  ready: boolean;
}

export type WorkspaceId = "patient" | "clinical" | "operations" | "management" | "admin";

export interface Workspace {
  id: WorkspaceId;
  name: string;
  description: string;
  icon: LucideIcon;
  persona: { name: string; role: string };
  nav: NavItem[];
}

const item = (
  slug: string,
  label: string,
  icon: LucideIcon,
  module: ModuleId,
  summary: string,
  ready = false,
): NavItem => ({ slug, label, icon, module, summary, ready });

export const WORKSPACES: Workspace[] = [
  {
    id: "patient",
    name: "Patient Portal",
    description: "Appointments, registration, records and follow-ups for patients and caregivers.",
    icon: UserRound,
    persona: { name: "Amara Okafor", role: "Patient · PT-20481" },
    nav: [
      item("", "Dashboard", LayoutDashboard, "M2", "Your care at a glance.", true),
      item("appointments", "Appointments", CalendarDays, "M2", "View, book and manage your appointments.", true),
      item("digital-registration", "Digital Registration", ClipboardList, "M2", "Complete pre-registration forms before you arrive.", true),
      item("visit-status", "Visit Status", Activity, "M2", "Follow your check-in, queue position and waiting status.", true),
      item("health-records", "Health Records", FolderHeart, "M3", "A connected index of your records across care providers.", true),
      item("documents", "Documents", FileText, "M3", "Extract and review fictional document text locally.", true),
      item("prescriptions", "Prescriptions", Pill, "M3", "View prescriptions shared with you by your care team."),
      item("diagnostic-results", "Diagnostic Results", FlaskConical, "M4", "See results once your care team has authorised their release."),
      item("follow-ups", "Follow-ups", CalendarCheck, "M4", "Track follow-up activities after your visits."),
      item("referrals", "Referrals", Share2, "M4", "Track referrals to other departments and providers."),
      item("messages", "Messages", MessageSquare, "M1", "Secure messages with your care team."),
      item("voice-receptionist", "Voice Receptionist", PhoneCall, "M1", "Try a simulated multilingual receptionist call.", true),
      item("ai-assistant", "AI Assistant", Sparkles, "M1", "Administrative help with questions such as opening hours and preparation. It will not give medical advice."),
      item("notifications", "Notifications", Bell, "M1", "Reminders and updates about your care."),
      item("profile-settings", "Profile and Settings", Settings, "M3", "Manage contact details, preferences and caregiver access."),
    ],
  },
  {
    id: "clinical",
    name: "Clinical Workspace",
    description: "Schedules, patient context and reviewable AI drafts for healthcare professionals.",
    icon: Stethoscope,
    persona: { name: "Dr. Elena Marsh", role: "General practitioner · PR-1001" },
    nav: [
      item("", "Dashboard", LayoutDashboard, "M5", "Today's clinic at a glance.", true),
      item("schedule", "Schedule", CalendarDays, "M2", "Daily and weekly clinic schedule.", true),
      item("patients", "Patients", Users, "M3", "Find patients and open their contextual workspace."),
      item("consultations", "Consultations", HeartPulse, "M5", "Work through consultations with the right context to hand.", true),
      item("ai-patient-summaries", "AI Patient Summaries", Sparkles, "M5", "Review AI-assisted pre-visit summaries before each consultation.", true),
      item("documentation", "Documentation", NotebookPen, "M5", "Draft and complete clinical and administrative documentation.", true),
      item("diagnostic-reviews", "Diagnostic Reviews", Microscope, "M4", "Track diagnostic results awaiting your review."),
      item("follow-ups", "Follow-ups", CalendarCheck, "M4", "Coordinate follow-up activities for your patients."),
      item("referrals", "Referrals", Share2, "M4", "Create and track referrals."),
      item("messages", "Messages", MessageSquare, "M1", "Secure communication with patients and colleagues."),
      item("tasks", "Tasks", ListTodo, "M4", "Activities assigned to you."),
      item("settings", "Settings", Settings, "M5", "Personal preferences and templates."),
    ],
  },
  {
    id: "operations",
    name: "Operations Workspace",
    description: "Appointments, check-in, queues and enquiries for front-desk and coordination teams.",
    icon: ClipboardCheck,
    persona: { name: "Jonas Reiter", role: "Front desk coordinator" },
    nav: [
      item("", "Dashboard", LayoutDashboard, "M2", "Today's patient flow at a glance.", true),
      item("appointments", "Appointments", CalendarDays, "M2", "Manage today's appointments across departments.", true),
      item("registration", "Registration", ClipboardList, "M2", "Review and complete patient registrations.", true),
      item("check-in", "Check-in", UserCheck, "M2", "Check patients in on arrival.", true),
      item("queue-centre", "Queue Centre", ListOrdered, "M2", "Manage waiting patients and consultation rooms.", true),
      item("call-centre", "Call Centre", PhoneCall, "M1", "Simulate inbound calls and staff handover.", true),
      item("enquiries", "Enquiries", MessagesSquare, "M1", "Respond to patient enquiries from every channel."),
      item("communication", "Communication", Megaphone, "M1", "Send reminders and operational messages."),
      item("follow-ups", "Follow-ups", CalendarCheck, "M4", "Coordinate follow-up bookings."),
      item("referrals", "Referrals", Share2, "M4", "Track referral progress."),
      item("diagnostic-coordination", "Diagnostic Coordination", FlaskConical, "M4", "Coordinate diagnostic bookings and preparation."),
      item("tasks", "Tasks", ListTodo, "M4", "Team tasks for today."),
      item("exceptions", "Exceptions", TriangleAlert, "M6", "Workflow exceptions that need attention."),
    ],
  },
  {
    id: "management",
    name: "Management Console",
    description: "Operational analytics and exception oversight for service leaders.",
    icon: ChartLine,
    persona: { name: "Priya Raman", role: "Operations director" },
    nav: [
      item("", "Dashboard", LayoutDashboard, "M6", "Illustrative operational analytics.", true),
      item("appointment-analytics", "Appointment Analytics", ChartColumn, "M6", "Booking, attendance and cancellation trends."),
      item("patient-flow-analytics", "Patient Flow Analytics", Activity, "M6", "Arrival, waiting and throughput patterns.", true),
      item("call-analytics", "Call Analytics", PhoneCall, "M6", "Review simulated call outcomes.", true),
      item("communication-analytics", "Communication Analytics", MessageSquare, "M6", "Enquiry volumes and response times."),
      item("care-coordination", "Care Coordination", Waypoints, "M4", "Follow-up, referral and diagnostic coordination overview."),
      item("workflow-exceptions", "Workflow Exceptions", TriangleAlert, "M6", "Exceptions across departments."),
      item("operational-reports", "Operational Reports", FileChartColumn, "M6", "Scheduled and on-demand operational reports."),
      item("department-performance", "Department Performance", Building2, "M6", "Compare operational indicators by department."),
    ],
  },
  {
    id: "admin",
    name: "Administration and Integration Console",
    description: "Organisation setup, access, templates and integration oversight.",
    icon: ShieldCheck,
    persona: { name: "Sam Whitlock", role: "Platform administrator" },
    nav: [
      item("", "Dashboard", LayoutDashboard, "M7", "Platform configuration at a glance.", true),
      item("organisations", "Organisations", Building2, "M7", "Manage organisations and sites."),
      item("departments", "Departments", Network, "M7", "Manage departments and services."),
      item("users", "Users", Users, "M7", "Manage user accounts."),
      item("roles-permissions", "Roles and Permissions", UserCog, "M7", "Define roles and contextual permissions."),
      item("practitioners", "Practitioners", Stethoscope, "M2", "Manage practitioner profiles."),
      item("scheduling-policies", "Scheduling Policies", CalendarCog, "M2", "Configure booking rules and slot templates."),
      item("workflow-templates", "Workflow Templates", Workflow, "M4", "Configure follow-up and referral workflows."),
      item("receptionist-settings", "AI Receptionist", PhoneCall, "M1", "Configure call routing and language switching.", true),
      item("knowledge-base", "Knowledge Base", BookOpen, "M1", "Maintain the administrative FAQ content used by assistants."),
      item("notification-templates", "Notification Templates", BellRing, "M1", "Maintain reminder and notification templates."),
      item("integrations", "Integrations", Plug, "M7", "Planned and simulated connections to external systems."),
      item("integration-logs", "Integration Logs", ScrollText, "M7", "Simulated connector activity."),
      item("ai-monitoring", "AI Monitoring", Bot, "M5", "Monitor AI usage, review rates and quality."),
      item("audit-logs", "Audit Logs", History, "M7", "Trace who did what and when."),
      item("system-health", "System Health", Gauge, "M7", "Service status and availability."),
      item("settings", "Settings", Settings, "M7", "Platform-wide settings."),
    ],
  },
];

export function getWorkspace(id: string | undefined): Workspace | undefined {
  return WORKSPACES.find((w) => w.id === id);
}

export function getNavItem(ws: Workspace, slug: string): NavItem | undefined {
  return ws.nav.find((n) => n.slug === slug);
}
