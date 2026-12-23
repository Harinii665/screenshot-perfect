import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];

export const ROLE_WORKSPACE: Record<AppRole, string> = {
  patient: "Patient Portal",
  doctor: "Clinical Workspace",
  operations_staff: "Operations Workspace",
  management: "Management Console",
  administrator: "Administration Console",
};

export interface PortalAnalytics {
  appointmentsTotal: number;
  appointmentsByStatus: Record<string, number>;
  noShowRatePercent: number;
  averageWaitMinutes: number;
  registeredPatients: number;
  activePractitioners: number;
  callsTotal: number;
  callsByOutcome: Record<string, number>;
  openCallbacks: number;
}

export interface PortalWorkspace {
  organization: { id: string; name: string; isFictional: boolean };
  role: AppRole;
  clinic: {
    version?: string;
    name: string;
    timezone: string;
    opensAt: string;
    closesAt: string;
    workingDays: number[];
    languages: string[];
    reception?: {
      defaultLanguage: string;
      greetings: Partial<Record<"English" | "Telugu" | "Hindi", string>>;
      mode: "hybrid" | "ai" | "human";
      timeout: number;
      overflow: boolean;
      afterHours: boolean;
      languageSwitch: boolean;
      handover: boolean;
      callback: boolean;
    };
  } | null;
  departments?: { id: string; name: string }[];
  ownPractitionerIds?: string[];
  appointmentsTotal?: number;
  patientsTotal?: number;
  practitioners: {
    id: string;
    name: string;
    specialty: string;
    hasAccount: boolean;
    isActive: boolean;
    isBookable: boolean;
    durationMinutes: number;
  }[];
  patients: {
    id: string;
    recordNumber: string;
    name: string;
    birthDate?: string;
    phone: string | null;
    email: string | null;
    registration: string;
    hasAccount: boolean;
  }[];
  appointments: {
    id: string;
    startsAt: string;
    type: string;
    status: string;
    location: string;
    patientName: string;
    practitionerName: string;
    patientRecordNumber?: string;
    patientId?: string;
    queueToken?: string | null;
    queueDate?: string | null;
    practitionerId?: string;
    departmentId?: string;
    departmentName?: string;
  }[];
  calls: {
    id: string;
    startedAt: string;
    language: string;
    status: string;
    category: string;
    outcome: string | null;
    handoverNotes: string | null;
  }[];
  openCallbackTotal?: number;
  callbacks: {
    id: string;
    callId?: string | null;
    callerName: string;
    callerPhone: string;
    reason: string | null;
    preferredTime: string | null;
    status: string;
  }[];
  analytics: PortalAnalytics | null;
  members: {
    id: string;
    isSelf?: boolean;
    name: string;
    email: string;
    role: AppRole;
    isActive: boolean;
  }[];
  invitations: {
    id: string;
    email: string;
    role: AppRole;
    expiresAt: string;
    state: "Pending" | "Accepted" | "Revoked" | "Expired";
  }[];
  audit: {
    id: string;
    createdAt: string;
    action: string;
    resource: string;
    actorRole: string | null;
  }[];
}

export interface PortalMembership {
  organizationId: string;
  name: string;
  role: AppRole;
}

export interface PortalData {
  profile: { id: string; email: string; name: string };
  memberships: PortalMembership[];
  workspace: PortalWorkspace | null;
}

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
