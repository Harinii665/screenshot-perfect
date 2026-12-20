import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  appointmentChanges,
  canBook,
  canReadLiveAvailability,
  buildMonthAvailability,
  calendarDayPlus,
  calendarMonthPlus,
  clinicDate,
  type AvailabilityRequest,
  type MonthAvailability,
  type OccupiedRange,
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

/** Read only existing appointment ranges as the authorised staff user; never expose
 * other patients' identity or use a service-role key. Patients' RLS views are partial
 * and deliberately cannot call this staff-only preview. */
export async function readPortalAvailability(
  db: Db,
  userId: string,
  request: AvailabilityRequest,
  now = new Date(),
): Promise<ActionResult<MonthAvailability>> {
  const { organizationId, practitionerId, patientId, month } = request;
  const role = await authorizedPortalRole(db, userId, organizationId);
  if (!role || !canReadLiveAvailability(role)) return denied;
  const [clinicRes, practitionerRes] = await Promise.all([
    db
      .from("clinic_settings")
      .select("clinic_name, timezone, opens_at, closes_at, working_days, supported_languages")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    db
      .from("practitioners")
      .select("consultation_duration_minutes")
      .eq("organization_id", organizationId)
      .eq("id", practitionerId)
      .eq("is_active", true)
      .eq("is_bookable", true)
      .maybeSingle(),
  ]);
  if (clinicRes.error || practitionerRes.error || !clinicRes.data || !practitionerRes.data) {
    return {
      ok: false,
      error: "The clinic or practitioner is no longer available. Refresh records.",
    };
  }
  const clinic = {
    name: clinicRes.data.clinic_name,
    timezone: clinicRes.data.timezone,
    opensAt: clinicRes.data.opens_at.slice(0, 5),
    closesAt: clinicRes.data.closes_at.slice(0, 5),
    workingDays: clinicRes.data.working_days,
    languages: clinicRes.data.supported_languages,
  };
  const today = clinicDate(now, clinic.timezone);
  const next = calendarMonthPlus(month, 1);
  if (
    !today ||
    !next ||
    month < today.slice(0, 7) ||
    month > calendarDayPlus(today, 365).slice(0, 7)
  ) {
    return { ok: false, error: "Choose a month within the booking window." };
  }
  // Pad UTC bounds to cover every clinic-local time, including timezone transitions.
  // Candidate generation below limits the response to the actual requested month.
  const from = calendarDayPlus(month + "-01", -2) + "T00:00:00Z";
  const to = calendarDayPlus(next + "-01", 2) + "T00:00:00Z";
  async function busyRanges(column: "practitioner_id" | "patient_id", value: string) {
    const ranges: OccupiedRange[] = [];
    // Paginate rather than assuming the API returns all matching rows.
    for (let offset = 0; offset < 20000;) {
      const result = await db
        .from("appointments")
        .select("starts_at, ends_at", { count: "exact" })
        .eq("organization_id", organizationId)
        .eq(column, value)
        .not("status", "in", "(cancelled,no_show)")
        .lt("starts_at", to)
        .gt("ends_at", from)
        .order("id")
        .range(offset, offset + 499);
      if (result.error || !result.data || result.count === null)
        throw new Error("Incomplete availability");
      for (const row of result.data) {
        if (!row.starts_at || !row.ends_at) throw new Error("Incomplete availability");
        ranges.push({ startsAt: row.starts_at, endsAt: row.ends_at });
      }
      offset += result.data.length;
      if (offset >= result.count) return ranges;
      if (!result.data.length) throw new Error("Incomplete availability");
    }
    throw new Error("Incomplete availability");
  }
  try {
    const [doctorRanges, patientRanges] = await Promise.all([
      busyRanges("practitioner_id", practitionerId),
      busyRanges("patient_id", patientId),
    ]);
    return {
      ok: true,
      ...buildMonthAvailability(
        clinic,
        month,
        practitionerRes.data.consultation_duration_minutes,
        [...doctorRanges, ...patientRanges],
        now,
      ),
    };
  } catch {
    return { ok: false, error: "Availability could not be checked. Try refreshing the calendar." };
  }
}
