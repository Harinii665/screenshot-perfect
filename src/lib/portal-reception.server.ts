import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "./portal-access.server";
import { normalizeName, normalizePatientPhone } from "./portal-registration";
import {
  browserTestPrefix,
  isBrowserTest,
  canManageCalls,
  testCallSchema,
  testCallRow,
  linkedCallbackSchema,
  callbackChangeSchema,
} from "./portal-reception";
import type { ActionResult } from "./portal-types";
import type { z } from "zod";
import { bookingIdentitySchema } from "./portal-conversation";

type Db = SupabaseClient<Database>;
async function allowed(db: Db, userId: string, org: string) {
  const role = await authorizedPortalRole(db, userId, org);
  return !!role && canManageCalls(role);
}
const denied = {
  ok: false,
  error: "This account cannot manage calls in this organisation.",
} as const;

export async function saveTestCall(
  db: Db,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ callId: string }>> {
  const parsed = testCallSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid completed test call." };
  const data = parsed.data;
  if (!(await allowed(db, userId, data.organizationId))) return denied;
  const row = testCallRow(data);
  // Recover a previous save after a lost response. The existing schema has no
  // unique test identifier; this is a sequential retry check, not atomic deduplication.
  const existing = await db
    .from("call_history")
    .select("id")
    .eq("organization_id", data.organizationId)
    .like("handover_notes", browserTestPrefix + data.testId + " ·%")
    .limit(1)
    .maybeSingle();
  if (existing.error) return { ok: false, error: "Could not check saved calls. Try again." };
  if (existing.data) return { ok: true, callId: existing.data.id };
  const saved = await db.from("call_history").insert(row).select("id").single();
  if (saved.error || !saved.data)
    return { ok: false, error: "Call not confirmed saved. Retry this same call or check history." };
  return { ok: true, callId: saved.data.id };
}

export async function saveLinkedCallback(
  db: Db,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ callbackId: string; historyUpdated: boolean }>> {
  const parsed = linkedCallbackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a patient and enter a callback reason." };
  const data = parsed.data;
  const org = data.organizationId;
  if (!(await allowed(db, userId, org))) return denied;
  const call = await db
    .from("call_history")
    .select("id, language, status, handover_notes")
    .eq("organization_id", org)
    .eq("id", data.callId)
    .maybeSingle();
  if (
    call.error ||
    !call.data ||
    call.data.status !== "callback" ||
    !isBrowserTest(call.data.handover_notes)
  )
    return {
      ok: false,
      error: "The saved test call is unavailable or did not request a callback.",
    };

  const previous = await db
    .from("callback_requests")
    .select("id")
    .eq("organization_id", org)
    .eq("call_id", data.callId)
    .limit(1)
    .maybeSingle();
  if (previous.error) return { ok: false, error: "Could not check existing callbacks. Try again." };
  let callbackId = previous.data?.id;
  if (!callbackId) {
    // Use the current organisation's authorised patient directory, never an
    // arbitrary client-supplied name/phone, and do not duplicate the patient.
    const directory = await db
      .rpc("list_patient_directory", { p_organization_id: org })
      .eq("id", data.patientId)
      .maybeSingle();
    const patient = directory.data;
    const phone = normalizePatientPhone(patient?.phone ?? "");
    if (directory.error || !patient || !phone)
      return { ok: false, error: "Patient or valid phone not found. Update registration first." };
    const created = await db
      .from("callback_requests")
      .insert({
        organization_id: org,
        call_id: data.callId,
        caller_name: patient.full_name,
        caller_phone: phone,
        language: call.data.language,
        reason: data.reason,
        preferred_time_window: data.preferredTime || null,
      })
      .select("id")
      .single();
    if (created.error || !created.data)
      return { ok: false, error: "Callback not confirmed saved. Retry or refresh records." };
    callbackId = created.data.id;
  }
  // The request is already saved, even if updating the call's outcome fails.
  const updated = await db
    .from("call_history")
    .update({ outcome: "callback_scheduled" })
    .eq("organization_id", org)
    .eq("id", data.callId)
    .eq("status", "callback")
    .select("id")
    .maybeSingle();
  return { ok: true, callbackId, historyUpdated: !updated.error && !!updated.data };
}

export async function changeSavedCallback(
  db: Db,
  userId: string,
  input: z.infer<typeof callbackChangeSchema>,
): Promise<ActionResult> {
  const parsed = callbackChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid callback action." };
  const data = parsed.data;
  if (!(await allowed(db, userId, data.organizationId))) return denied;
  // Conditional update prevents overwriting an already closed callback.
  const updated = await db
    .from("callback_requests")
    .update({
      status: data.status,
      resolved_at: data.status === "resolved" ? new Date().toISOString() : null,
    })
    .eq("organization_id", data.organizationId)
    .eq("id", data.callbackId)
    .in("status", ["pending", "assigned"])
    .select("id")
    .maybeSingle();
  if (updated.error || !updated.data)
    return {
      ok: false,
      error: "Callback is no longer open or could not be updated. Refresh records.",
    };
  return { ok: true };
}

// Matching fictional records is a staff workflow, not patient authentication.
export async function identifyBookingPatient(
  db: Db,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ patientId: string }>> {
  const parsed = bookingIdentitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "No unique patient match." };
  const { organizationId, name, phone, birthDate } = parsed.data;
  if (!(await allowed(db, userId, organizationId))) return denied;
  const directory = await db
    .rpc("list_patient_directory", { p_organization_id: organizationId }, { count: "exact" })
    .eq("dob", birthDate)
    .select("id,phone,full_name");
  if (directory.error || !directory.data || directory.count !== directory.data.length)
    return { ok: false, error: "No unique patient match." };
  const matches = directory.data.filter(
    (p) =>
      normalizePatientPhone(p.phone ?? "") === phone &&
      normalizeName(p.full_name ?? "") === normalizeName(name),
  );
  if (matches.length !== 1) return { ok: false, error: "No unique patient match." };
  return { ok: true, patientId: matches[0]!.id };
}
