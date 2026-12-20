import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  appointmentChanges,
  canBook,
  type AppointmentChangeRequest,
  type BookingRequest,
} from "./portal-appointments";
import { safeMessage } from "./portal.server";
import type { ActionResult } from "./portal-types";
import { authorizedPortalRole } from "./portal-access.server";

type Db = SupabaseClient<Database>;
const denied = {
  ok: false,
  error: "This action is not available for your organisation or account.",
} as const;

export async function savePortalBooking(
  db: Db,
  userId: string,
  input: BookingRequest,
): Promise<ActionResult<{ appointmentId: string }>> {
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canBook(role)) return denied;
  // RPC validates patient ownership, clinic, hours, active practitioner and conflicts,
  // and writes the audit record in the same transaction as the new appointment.
  const { data, error } = await db.rpc("book_appointment", {
    p_organization_id: input.organizationId,
    p_patient_id: input.patientId,
    p_practitioner_id: input.practitionerId,
    p_start_time: input.startsAt,
    p_appointment_type: input.type,
  });
  if (error || !data)
    return {
      ok: false,
      error: error
        ? safeMessage(error, "Appointment could not be booked.")
        : "Appointment could not be booked.",
    };
  return { ok: true, appointmentId: data };
}

export async function savePortalAppointmentChange(
  db: Db,
  userId: string,
  input: AppointmentChangeRequest,
): Promise<ActionResult> {
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canBook(role)) return denied;
  // Reject an appointment ID belonging to another organisation, even if the caller is
  // a member of that other organisation. RLS also filters these results by identity.
  const { data: appointment, error: readError } = await db
    .from("appointments")
    .select("status")
    .eq("organization_id", input.organizationId)
    .eq("id", input.appointmentId)
    .maybeSingle();
  if (readError || !appointment) return denied;
  if (!appointmentChanges(role, appointment.status).includes(input.status)) {
    return {
      ok: false,
      error: "This appointment status has changed. Refresh records and try again.",
    };
  }
  const { error } = await db.rpc("transition_appointment", {
    p_appointment_id: input.appointmentId,
    p_status: input.status,
  });
  if (error) return { ok: false, error: safeMessage(error, "Appointment could not be updated.") };
  return { ok: true };
}
