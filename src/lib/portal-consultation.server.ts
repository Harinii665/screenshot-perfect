import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "./portal-access.server";
import { clinicDate } from "./portal-appointments";
import type { ConsultationRequest } from "./portal-consultation";
import { safeMessage } from "./portal.server";
import type { ActionResult } from "./portal-types";

type Db = SupabaseClient<Database>;
const denied = {
  ok: false,
  error: "This consultation is not available for your clinical account.",
} as const;

/** Only the assigned, active doctor can use this action, as their own authenticated
 * Supabase client. The existing transition RPC rechecks ownership and current status
 * under lock and audits the update. No clinical notes, prescriptions or diagnoses are generated. */
export async function savePortalConsultationChange(
  db: Db,
  userId: string,
  request: ConsultationRequest,
  now = new Date(),
): Promise<ActionResult> {
  const { organizationId, appointmentId, status } = request;
  if (status !== "in_consultation" && status !== "completed") return denied;
  if ((await authorizedPortalRole(db, userId, organizationId)) !== "doctor") return denied;

  const [visit, clinic] = await Promise.all([
    db
      .from("appointments")
      .select("id, practitioner_id, patient_id, status, starts_at, queue_token")
      .eq("organization_id", organizationId)
      .eq("id", appointmentId)
      .maybeSingle(),
    db
      .from("clinic_settings")
      .select("timezone")
      .eq("organization_id", organizationId)
      .maybeSingle(),
  ]);
  if (visit.error || !visit.data || clinic.error || !clinic.data) return denied;
  const doctor = await db
    .from("practitioners")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("id", visit.data.practitioner_id)
    .eq("profile_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  if (doctor.error || !doctor.data) return denied;

  const today = clinicDate(now, clinic.data.timezone);
  const date = visit.data.starts_at
    ? clinicDate(new Date(visit.data.starts_at), clinic.data.timezone)
    : "";
  if (!today || !date)
    return { ok: false, error: "The visit date could not be confirmed. Refresh records." };
  if (status === "in_consultation") {
    if (
      date !== today ||
      !["checked_in", "waiting"].includes(visit.data.status) ||
      !visit.data.queue_token
    )
      return {
        ok: false,
        error: "Only today's checked-in patient with a queue token can start a consultation.",
      };
    const patient = await db
      .from("patients")
      .select("registration_status")
      .eq("organization_id", organizationId)
      .eq("id", visit.data.patient_id)
      .maybeSingle();
    if (patient.error || patient.data?.registration_status !== "Complete")
      return {
        ok: false,
        error: "Verified registration is required before starting the consultation.",
      };
  } else if (date > today || visit.data.status !== "in_consultation") {
    return { ok: false, error: "Only a visit already in consultation can be completed." };
  }
  const { data, error } = await db.rpc("transition_appointment", {
    p_appointment_id: appointmentId,
    p_status: status,
  });
  if (error || data !== status)
    return {
      ok: false,
      error: error
        ? safeMessage(error, "The visit status could not be updated. Refresh records and retry.")
        : "The visit status could not be confirmed. Refresh records before retrying.",
    };
  return { ok: true };
}
