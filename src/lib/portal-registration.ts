import { z } from "zod";
import type { AppRole, PortalWorkspace } from "./portal-types";

export const patientGenders = ["Female", "Male", "Other", "Prefer not to say"] as const;

export const patientRegistrationSchema = z.object({
  organizationId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  birthDate: z.iso.date().refine((day) => day >= "1900-01-01", "Enter a valid birth date"),
  gender: z.enum(patientGenders).optional(),
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[+0-9().\s-]*$/, "Enter a phone number")
    .optional(),
  email: z.union([z.email().max(254), z.literal("")]).optional(),
});

export type PatientRegistration = z.infer<typeof patientRegistrationSchema>;
export function canRegisterPatient(role: AppRole) {
  return role === "operations_staff" || role === "administrator";
}
export function normalizeName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
export function probableDuplicate(
  records: readonly { full_name: string; dob: string }[],
  name: string,
  dob: string,
) {
  return records.some((p) => normalizeName(p.full_name) === normalizeName(name) && p.dob === dob);
}
export function searchPatients(patients: PortalWorkspace["patients"], query: string) {
  const q = normalizeName(query);
  if (!q) return patients;
  return patients.filter((p) =>
    [p.name, p.recordNumber, p.phone ?? "", p.email ?? "", p.birthDate ?? ""].some((value) =>
      normalizeName(value).includes(q),
    ),
  );
}
