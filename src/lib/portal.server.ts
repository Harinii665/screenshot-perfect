import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";

import type {
  PortalAnalytics,
  PortalData,
  PortalMembership,
  PortalWorkspace,
} from "./portal-types";

import { readPortalRecords } from "./portal-records.server";

type Db = SupabaseClient<Database>;

// Codes raised on purpose by the database with messages written for people.
const SAFE_CODES = new Set(["42501", "22023", "23P01"]);
export function safeMessage(error: { code?: string; message: string }, fallback: string): string {
  return error.code && SAFE_CODES.has(error.code) ? error.message : fallback;
}

function check(step: string, error: { message: string } | null): void {
  if (!error) return;
  // Do not log backend error messages that may include private record values.
  console.error(`[portal] ${step}: read failed`);
  throw new Error("Your workspace could not be loaded.");
}

const analyticsSchema = z.object({
  appointments_total: z.number(),
  appointments_by_status: z.record(z.string(), z.number()),
  no_show_rate_percent: z.number(),
  average_wait_minutes: z.number(),
  registered_patients: z.number(),
  active_practitioners: z.number(),
  calls_total: z.number(),
  calls_by_outcome: z.record(z.string(), z.number()),
  open_callbacks: z.number(),
});

/** Everything is read with the caller's own client, so Row Level Security decides what comes back. */
export async function loadPortal(
  db: Db,
  userId: string,
  organizationId?: string,
): Promise<PortalData> {
  const [profileRes, membershipRes] = await Promise.all([
    db.from("profiles").select("id, email, full_name").eq("id", userId).maybeSingle(),
    db
      .from("organization_memberships")
      .select("organization_id, role")
      .eq("profile_id", userId)
      .eq("is_active", true)
      .order("created_at"),
  ]);
  check("profile", profileRes.error);
  check("memberships", membershipRes.error);
  const profile = {
    id: userId,
    email: profileRes.data?.email ?? "",
    name: profileRes.data?.full_name ?? "",
  };
  const active = membershipRes.data ?? [];
  if (!active.length) return { profile, memberships: [], workspace: null };
  const orgs = await db
    .from("organizations")
    .select("id, name, is_fictional")
    .in(
      "id",
      active.map((m) => m.organization_id),
    );
  check("member organisations", orgs.error);
  // This deployment is explicitly limited to the fictional test organisations.
  const memberships: PortalMembership[] = active.flatMap((m) => {
    const org = orgs.data?.find((o) => o.id === m.organization_id && o.is_fictional);
    return org ? [{ organizationId: org.id, name: org.name, role: m.role }] : [];
  });
  const membership = organizationId
    ? memberships.find((m) => m.organizationId === organizationId)
    : memberships[0];
  if (!membership) {
    if (organizationId) throw new Error("Organisation not available for this account.");
    return { profile, memberships, workspace: null };
  }

  const org = membership.organizationId;
  const role = membership.role;
  const staff = role === "operations_staff" || role === "administrator";
  const clinical = role === "patient" || role === "doctor";

  const [orgRes, clinicRes, practRes, deptRes] = await Promise.all([
    db.from("organizations").select("id, name, is_fictional").eq("id", org).maybeSingle(),
    db
      .from("clinic_settings")
      .select(
        "updated_at, clinic_name, timezone, opens_at, closes_at, working_days, supported_languages, default_language, greetings, routing_mode, overflow_timeout_seconds, overflow_enabled, after_hours_enabled, language_switch_enabled, staff_handover_enabled, callback_enabled",
      )
      .eq("organization_id", org)
      .maybeSingle(),
    db
      .from("practitioners")
      .select(
        "id, display_name, specialty, profile_id, is_active, is_bookable, consultation_duration_minutes",
      )
      .eq("organization_id", org)
      .order("display_name"),
    db.from("departments").select("id, name").eq("organization_id", org).order("name"),
  ]);
  check("organisation", orgRes.error);
  check("clinic", clinicRes.error);
  check("practitioners", practRes.error);
  check("departments", deptRes.error);
  if (!orgRes.data || !orgRes.data.is_fictional)
    throw new Error("Your workspace could not be loaded.");

  const workspace: PortalWorkspace = {
    organization: {
      id: orgRes.data.id,
      name: orgRes.data.name,
      isFictional: orgRes.data.is_fictional,
    },
    role,
    clinic: clinicRes.data && {
      ...(role === "administrator" ? { version: clinicRes.data.updated_at } : {}),
      name: clinicRes.data.clinic_name,
      timezone: clinicRes.data.timezone,
      opensAt: clinicRes.data.opens_at.slice(0, 5),
      closesAt: clinicRes.data.closes_at.slice(0, 5),
      workingDays: clinicRes.data.working_days,
      languages: clinicRes.data.supported_languages,
      reception: {
        defaultLanguage: clinicRes.data.default_language,
        greetings: Object.fromEntries(
          Object.entries(
            clinicRes.data.greetings &&
              typeof clinicRes.data.greetings === "object" &&
              !Array.isArray(clinicRes.data.greetings)
              ? clinicRes.data.greetings
              : {},
          ).filter(([, value]) => typeof value === "string"),
        ),
        mode: clinicRes.data.routing_mode,
        timeout: clinicRes.data.overflow_timeout_seconds,
        overflow: clinicRes.data.overflow_enabled,
        afterHours: clinicRes.data.after_hours_enabled,
        languageSwitch: clinicRes.data.language_switch_enabled,
        handover: clinicRes.data.staff_handover_enabled,
        callback: clinicRes.data.callback_enabled,
      },
    },
    departments: deptRes.data ?? [],
    ...(role === "doctor"
      ? {
          ownPractitionerIds: (practRes.data ?? [])
            .filter((p) => p.profile_id === userId && p.is_active)
            .map((p) => p.id),
        }
      : {}),
    practitioners: (practRes.data ?? []).map((p) => ({
      id: p.id,
      name: p.display_name,
      specialty: p.specialty,
      hasAccount: p.profile_id !== null,
      isActive: p.is_active,
      isBookable: p.is_bookable,
      durationMinutes: p.consultation_duration_minutes,
    })),
    patients: [],
    appointments: [],
    calls: [],
    callbacks: [],
    analytics: null,
    members: [],
    invitations: [],
    audit: [],
  };

  if (clinical) {
    const result = await readPortalRecords((from, to) => {
      let query = db
        .from("patients")
        .select(
          "id, medical_record_number, full_name, phone, email, registration_status, profile_id",
          { count: "exact" },
        )
        .eq("organization_id", org);
      // Add an explicit ownership filter in addition to row-level security.
      if (role === "patient") query = query.eq("profile_id", userId);
      return query.order("full_name").order("id").range(from, to);
    });
    if (role === "patient" && result.rows.some((p) => p.profile_id !== userId))
      throw new Error("Your workspace could not be loaded.");
    workspace.patientsTotal = result.total;
    workspace.patients = result.rows.map((p) => ({
      id: p.id,
      recordNumber: p.medical_record_number,
      name: p.full_name,
      phone: p.phone,
      email: p.email,
      registration: p.registration_status,
      hasAccount: p.profile_id !== null,
    }));
  } else if (staff) {
    const result = await readPortalRecords((from, to) =>
      db
        .rpc("list_patient_directory", { p_organization_id: org }, { count: "exact" })
        .order("full_name")
        .order("id")
        .range(from, to),
    );
    workspace.patientsTotal = result.total;
    workspace.patients = result.rows.map((p) => ({
      id: p.id,
      recordNumber: p.medical_record_number,
      name: p.full_name,
      phone: p.phone,
      email: p.email,
      registration: p.registration_status,
      hasAccount: p.has_account,
      birthDate: p.dob,
    }));
  }

  if (clinical || staff) {
    // RLS remains the authorization boundary. Independently constrain clinical
    // snapshots so an overly broad read cannot expose another person's visits.
    const scope =
      role === "patient"
        ? { column: "patient_id" as const, ids: workspace.patients.map((p) => p.id) }
        : role === "doctor"
          ? { column: "practitioner_id" as const, ids: workspace.ownPractitionerIds ?? [] }
          : null;
    const scopeIds = new Set(scope?.ids ?? []);
    const result =
      scope && !scope.ids.length
        ? { rows: [], total: 0 }
        : await readPortalRecords((from, to) => {
            let query = db
              .from("appointments")
              .select(
                "id, starts_at, appointment_type, status, location, patient_id, practitioner_id, department_id, queue_token, queue_date",
                { count: "exact" },
              )
              .eq("organization_id", org);
            if (scope) query = query.in(scope.column, scope.ids);
            return query.order("starts_at", { ascending: false }).order("id").range(from, to);
          });
    if (scope && result.rows.some((a) => !scopeIds.has(a[scope.column])))
      throw new Error("Your workspace could not be loaded.");
    if (role === "doctor") {
      const assigned = new Set(result.rows.map((a) => a.patient_id));
      workspace.patients = workspace.patients.filter((p) => assigned.has(p.id));
      // The list is restricted to assignments actually present in this bounded snapshot.
      workspace.patientsTotal = workspace.patients.length;
    }
    workspace.appointmentsTotal = result.total;
    const patients = new Map(workspace.patients.map((p) => [p.id, p]));
    const practitionerNames = new Map(workspace.practitioners.map((p) => [p.id, p.name]));
    const departmentNames = new Map(workspace.departments?.map((d) => [d.id, d.name]));
    workspace.appointments = result.rows.map((a) => ({
      id: a.id,
      startsAt: a.starts_at ?? "",
      type: a.appointment_type,
      status: a.status,
      location: a.location,
      patientName: patients.get(a.patient_id)?.name ?? "—",
      patientRecordNumber: patients.get(a.patient_id)?.recordNumber ?? "",
      patientId: a.patient_id,
      queueToken: a.queue_token ?? null,
      queueDate: a.queue_date ?? null,
      practitionerName: practitionerNames.get(a.practitioner_id) ?? "—",
      practitionerId: a.practitioner_id,
      departmentId: a.department_id,
      departmentName: departmentNames.get(a.department_id) ?? "—",
    }));
  }

  if (staff) {
    const [calls, callbacks, invitations, open] = await Promise.all([
      db
        .from("call_history")
        .select("id, started_at, language, status, enquiry_category, outcome, handover_notes")
        .eq("organization_id", org)
        .order("started_at", { ascending: false })
        .limit(50),
      db
        .from("callback_requests")
        .select("id, call_id, caller_name, caller_phone, reason, preferred_time_window, status")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("organization_invitations")
        .select("id, email, role, expires_at, accepted_at, revoked_at")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .limit(50),
      readPortalRecords((from, to) =>
        db
          .from("callback_requests")
          .select("id, call_id, caller_name, caller_phone, reason, preferred_time_window, status", {
            count: "exact",
          })
          .eq("organization_id", org)
          .in("status", ["pending", "assigned"])
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
    ]);
    check("calls", calls.error);
    check("callbacks", callbacks.error);
    check("invitations", invitations.error);
    workspace.calls = (calls.data ?? []).map((c) => ({
      id: c.id,
      startedAt: c.started_at,
      language: c.language,
      status: c.status,
      category: c.enquiry_category,
      outcome: c.outcome,
      handoverNotes: c.handover_notes,
    }));
    workspace.openCallbackTotal = open.total;
    // Keep the most recent history and include older open work once, oldest first.
    const openIds = new Set(open.rows.map((row) => row.id));
    workspace.callbacks = [
      ...open.rows,
      ...(callbacks.data ?? []).filter((row) => !openIds.has(row.id)),
    ].map((c) => ({
      id: c.id,
      callId: c.call_id,
      callerName: c.caller_name,
      callerPhone: c.caller_phone,
      reason: c.reason,
      preferredTime: c.preferred_time_window,
      status: c.status,
    }));
    const now = Date.now();
    workspace.invitations = (invitations.data ?? []).map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      expiresAt: i.expires_at,
      state: i.accepted_at
        ? "Accepted"
        : i.revoked_at
          ? "Revoked"
          : Date.parse(i.expires_at) <= now
            ? "Expired"
            : "Pending",
    }));
  }

  if (role === "management" || role === "administrator") {
    const res = await db.rpc("get_management_analytics", { p_organization_id: org });
    check("analytics", res.error);
    const a = analyticsSchema.parse(res.data);
    const analytics: PortalAnalytics = {
      appointmentsTotal: a.appointments_total,
      appointmentsByStatus: a.appointments_by_status,
      noShowRatePercent: a.no_show_rate_percent,
      averageWaitMinutes: a.average_wait_minutes,
      registeredPatients: a.registered_patients,
      activePractitioners: a.active_practitioners,
      callsTotal: a.calls_total,
      callsByOutcome: a.calls_by_outcome,
      openCallbacks: a.open_callbacks,
    };
    workspace.analytics = analytics;
  }

  if (role === "administrator") {
    const [members, audit] = await Promise.all([
      db
        .from("organization_memberships")
        .select("id, profile_id, role, is_active")
        .eq("organization_id", org)
        .order("created_at"),
      db
        .from("audit_logs")
        .select("id, created_at, action, resource_type, actor_role")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .limit(25),
    ]);
    check("members", members.error);
    check("audit", audit.error);
    const ids = (members.data ?? []).map((m) => m.profile_id);
    const people = ids.length
      ? await db.from("profiles").select("id, email, full_name").in("id", ids)
      : { data: [], error: null };
    check("member profiles", people.error);
    const byId = new Map((people.data ?? []).map((p) => [p.id, p]));
    workspace.members = (members.data ?? []).map((m) => ({
      id: m.id,
      isSelf: m.profile_id === userId,
      name: byId.get(m.profile_id)?.full_name ?? "—",
      email: byId.get(m.profile_id)?.email ?? "—",
      role: m.role,
      isActive: m.is_active,
    }));
    workspace.audit = (audit.data ?? []).map((a) => ({
      id: a.id,
      createdAt: a.created_at,
      action: a.action,
      resource: a.resource_type,
      actorRole: a.actor_role,
    }));
  }

  return { profile, memberships, workspace };
}
