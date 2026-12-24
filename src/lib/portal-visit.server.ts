import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "./portal-access.server";
import { clinicDate } from "./portal-appointments";
import { canManageVisits, type VisitAction } from "./portal-visit";
import { safeMessage } from "./portal.server";
import type { ActionResult } from "./portal-types";

type Db = SupabaseClient<Database>;
const denied = {
  ok: false,
  error: "This action is not available for your organisation or account.",
} as const;

export async function verifyPortalRegistration(
  db: Db,
  userId: string,
  input: { organizationId: string; patientId: string },
): Promise<ActionResult> {
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canManageVisits(role)) return denied;
  // The RPC locks the patient, validates the same organisation and audits verification.
  const { data, error } = await db.rpc("verify_patient_registration", {
    p_organization_id: input.organizationId,
    p_patient_id: input.patientId,
  });
  if (error || data !== "Complete") {
    return {
      ok: false,
      error:
        error?.code === "22023"
          ? "Registration verification was refused. Check the saved name and birth date. Verification requires a phone or email; add the missing phone number to this record."
          : error
            ? safeMessage(error, "Registration could not be verified. Refresh records and retry.")
            : "Registration could not be verified. Refresh records and retry.",
    };
  }
  return { ok: true };
}

export async function checkInPortalVisit(
  db: Db,
  userId: string,
  input: VisitAction,
): Promise<ActionResult<{ queueToken: string }>> {
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canManageVisits(role)) return denied;
  // The database, not the browser, validates today's clinic-local date, registration,
  // appointment status and membership, and issues the token atomically.
  const { data, error } = await db.rpc("check_in_appointment", {
    p_organization_id: input.organizationId,
    p_appointment_id: input.appointmentId,
  });
  const row = data?.[0];
  if (
    error ||
    row?.appointment_id !== input.appointmentId ||
    !row.queue_token ||
    !["checked_in", "waiting"].includes(row.status)
  ) {
    return {
      ok: false,
      error: error
        ? safeMessage(error, "Check-in could not be completed. Refresh records and try again.")
        : "Check-in could not be confirmed. Refresh records before retrying.",
    };
  }
  return { ok: true, queueToken: row.queue_token };
}

export async function placePortalVisitInQueue(
  db: Db,
  userId: string,
  input: VisitAction,
  now = new Date(),
): Promise<ActionResult> {
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canManageVisits(role)) return denied;
  const [visit, clinic] = await Promise.all([
    db
      .from("appointments")
      .select("status, starts_at, queue_token")
      .eq("organization_id", input.organizationId)
      .eq("id", input.appointmentId)
      .maybeSingle(),
    db
      .from("clinic_settings")
      .select("timezone")
      .eq("organization_id", input.organizationId)
      .maybeSingle(),
  ]);
  if (visit.error || !visit.data || clinic.error || !clinic.data) return denied;
  const today = clinicDate(now, clinic.data.timezone);
  if (visit.data.status === "in_consultation")
    return {
      ok: false,
      error: "Consultation already started. No queue change is needed. Refresh records.",
    };
  if (visit.data.status === "completed")
    return { ok: false, error: "This visit is already complete. Refresh records." };
  if (visit.data.status === "waiting")
    return { ok: false, error: "This patient is already waiting. Refresh records." };
  if (
    !today ||
    !visit.data.starts_at ||
    clinicDate(new Date(visit.data.starts_at), clinic.data.timezone) !== today ||
    visit.data.status !== "checked_in" ||
    !visit.data.queue_token
  ) {
    return {
      ok: false,
      error:
        "Only a checked-in visit with a token for today can be marked waiting. Refresh records.",
    };
  }
  // The existing RPC checks current membership again, validates the state transition
  // and records the audit event; an arbitrary client status is never passed through.
  const { data, error } = await db.rpc("transition_appointment", {
    p_appointment_id: input.appointmentId,
    p_status: "waiting",
  });
  if (error || data !== "waiting")
    return {
      ok: false,
      error: error
        ? safeMessage(error, "Queue status could not be updated.")
        : "Queue status could not be confirmed.",
    };
  return { ok: true };
}
