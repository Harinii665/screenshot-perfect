import {
  CalendarDays,
  History,
  PhoneCall,
  Settings,
  Users,
  ClipboardList,
  FileText,
} from "lucide-react";
import { ROLE_WORKSPACE, type AppRole } from "./portal-types";
import { getWorkspace, type NavItem, type Workspace, type WorkspaceId } from "./workspaces";

const ids: Record<AppRole, WorkspaceId> = {
  patient: "patient",
  doctor: "clinical",
  operations_staff: "operations",
  management: "management",
  administrator: "admin",
};

// Only enabled authenticated sections are exposed here, including explicitly local OCR.
// The public demo's readiness flags and persona are not authorization decisions.
const sections: Record<AppRole, readonly string[]> = {
  patient: [
    "",
    "appointments",
    "digital-registration",
    "visit-status",
    "follow-ups",
    "ai-assistant",
    "notifications",
    "profile-settings",
  ],
  doctor: ["", "schedule", "patients", "consultations", "documentation", "follow-ups", "settings"],
  operations_staff: [
    "",
    "appointments",
    "registration",
    "check-in",
    "queue-centre",
    "follow-ups",
    "call-centre",
    "enquiries",
  ],
  management: ["", "appointment-analytics", "patient-flow-analytics", "call-analytics"],
  administrator: [
    "",
    "organisations",
    "users",
    "roles-permissions",
    "practitioners",
    "scheduling-policies",
    "receptionist-settings",
    "audit-logs",
  ],
};

const extra = (slug: string, label: string, icon: NavItem["icon"]): NavItem => ({
  slug,
  label,
  icon,
  module: "M7",
  summary: "",
  ready: true,
});

export function signedInWorkspace(role: AppRole, name: string, organisation: string): Workspace {
  const original = getWorkspace(ids[role])!;
  const nav = original.nav
    .filter((item) => sections[role].includes(item.slug))
    .map((item) => ({ ...item, ready: true }));
  if (role === "patient") {
    nav.splice(4, 0, extra("visit-history", "Visit History", History));
    nav.splice(
      nav.findIndex((item) => item.slug === "profile-settings"),
      0,
      extra("medical-documents", "Medical Documents", FileText),
    );
  }
  if (role === "doctor") {
    nav.splice(3, 0, extra("pre-visit-overview", "Pre-visit Overview", ClipboardList));
    nav.splice(
      nav.findIndex((item) => item.slug === "documentation") + 1,
      0,
      extra("document-review", "Document Review", FileText),
    );
  }
  if (role === "administrator") {
    nav.splice(
      nav.length - 1,
      0,
      extra("patient-directory", "Patient directory", Users),
      extra("appointments", "Appointments", CalendarDays),
      extra("call-centre", "Call Centre", PhoneCall),
    );
  }
  if (role !== "patient" && role !== "doctor")
    nav.push(extra("account", "Account and invitations", Settings));
  return { ...original, name: ROLE_WORKSPACE[role], persona: { name, role: organisation }, nav };
}

export function activePortalSection(workspace: Workspace, requested: string | undefined): string {
  return workspace.nav.some((item) => item.slug === requested) ? requested! : "";
}
