import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "./portal-access.server";
import { clinicDate } from "./portal-appointments";
import {
  canRegisterPatient,
  patientRegistrationSchema,
  patientPhoneUpdateSchema,
  probableDuplicate,
  type PatientRegistration,
} from "./portal-registration";
import type { ActionResult } from "./portal-types";

type Db = SupabaseClient<Database>;
export async function savePatientRegistration(
  db: Db,
  userId: string,
  request: PatientRegistration,
): Promise<ActionResult<{ patientId: string; recordNumber: string }>> {
  const validated = patientRegistrationSchema.safeParse(request);
  if (!validated.success)
    return { ok: false, error: "Check the name, birth date and required phone number." };
  const input = validated.data;
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canRegisterPatient(role))
    return { ok: false, error: "This account cannot register patients in this organisation." };

  const clinic = await db
    .from("clinic_settings")
    .select("timezone")
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  if (clinic.error) return { ok: false, error: "Unable to check the clinic's date. Try again." };
  const today = clinicDate(new Date(), clinic.data?.timezone ?? "UTC");
  if (!today || input.birthDate > today)
    return { ok: false, error: "Birth date cannot be in the future." };

  // Refresh the staff-authorised directory before creation, not just the stale browser state.
  // A same-name/same-DOB match requires review. This is not a database uniqueness constraint:
  // people can share a name and DOB, and simultaneous registrations may still need reconciliation.
  const directory = await db.rpc("list_patient_directory", {
    p_organization_id: input.organizationId,
  });
  if (directory.error || !directory.data)
    return {
      ok: false,
      error: "Unable to check for existing patients. Try again before registering.",
    };
  if (probableDuplicate(directory.data, input.name, input.birthDate))
    return {
      ok: false,
      error:
        "A record with this name and birth date already exists. Search the patient directory and verify the record before creating another.",
    };

  // Only a server-generated record number is sent; SQL enforces organisation + MRN uniqueness.
  const recordNumber = "PT-" + randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
  const { data, error } = await db.rpc("register_patient", {
    p_organization_id: input.organizationId,
    p_medical_record_number: recordNumber,
    p_full_name: input.name,
    p_dob: input.birthDate,
    ...(input.gender ? { p_gender: input.gender } : {}),
    p_phone: input.phone,
    ...(input.email ? { p_email: input.email } : {}),
  });
  if (error || !data)
    return {
      ok: false,
      error: "Patient could not be registered. Refresh the directory before trying again.",
    };
  return { ok: true, patientId: data, recordNumber };
}

// Update only this existing patient record, through the staff-scoped audited RPC.
export async function savePatientPhone(
  db: Db,
  userId: string,
  request: { organizationId: string; patientId: string; phone: string },
): Promise<ActionResult<{ phone: string }>> {
  const validated = patientPhoneUpdateSchema.safeParse(request);
  if (!validated.success) return { ok: false, error: "Enter a valid phone number." };
  const input = validated.data;
  const role = await authorizedPortalRole(db, userId, input.organizationId);
  if (!role || !canRegisterPatient(role))
    return { ok: false, error: "This account cannot update patient contact details." };
  const { data, error } = await db.rpc("update_patient_phone", {
    p_organization_id: input.organizationId,
    p_patient_id: input.patientId,
    p_phone: input.phone,
  });
  if (error || data !== input.phone)
    return { ok: false, error: "Phone number could not be saved. Refresh records and retry." };
  return { ok: true, phone: data };
}
