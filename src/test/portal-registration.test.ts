import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  patientRegistrationSchema,
  probableDuplicate,
  searchPatients,
} from "@/lib/portal-registration";
import { savePatientRegistration } from "@/lib/portal-registration.server";
import type { AppRole, PortalWorkspace } from "@/lib/portal-types";

const org = "10000000-0000-4000-8000-000000000001";
const otherOrg = "10000000-0000-4000-8000-000000000002";
const request = { organizationId: org, name: "Fictional Patient", birthDate: "1995-04-12" };
const directory = [{ full_name: "Existing Person", dob: "1990-03-01" }];

function database(
  options: {
    role?: AppRole | null;
    fictional?: boolean;
    memberOrg?: string;
    directoryError?: boolean;
    duplicate?: boolean;
    registrationError?: boolean;
  } = {},
) {
  const role = options.role === undefined ? "operations_staff" : options.role;
  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {};
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((key: string, value: unknown) => {
        filters[key] = value;
        return chain;
      }),
      maybeSingle: vi.fn(async () => ({
        data:
          table === "organization_memberships"
            ? role &&
              filters["organization_id"] === (options.memberOrg ?? org) &&
              filters["profile_id"] === "user" &&
              filters["is_active"] === true
              ? { role }
              : null
            : table === "organizations"
              ? { is_fictional: options.fictional ?? true }
              : table === "clinic_settings"
                ? { timezone: "Asia/Kolkata" }
                : null,
        error: null,
      })),
    };
    return chain;
  });
  const rpc = vi.fn(async (name: string, _data: unknown) => {
    if (name === "list_patient_directory")
      return {
        data: options.directoryError
          ? null
          : options.duplicate
            ? [...directory, { full_name: "  FICTIONAL   Patient ", dob: request.birthDate }]
            : directory,
        error: options.directoryError ? { code: "42501", message: "denied" } : null,
      };
    return {
      data: options.registrationError ? null : "new-id",
      error: options.registrationError
        ? { code: "23505", message: "internal unique constraint details" }
        : null,
    };
  });
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, rpc };
}

it("validates names, calendar dates and optional contacts", () => {
  expect(patientRegistrationSchema.safeParse(request).success).toBe(true);
  expect(patientRegistrationSchema.safeParse({ ...request, name: "  " }).success).toBe(false);
  expect(patientRegistrationSchema.safeParse({ ...request, birthDate: "2026-02-31" }).success).toBe(
    false,
  );
  expect(patientRegistrationSchema.safeParse({ ...request, birthDate: "1899-01-01" }).success).toBe(
    false,
  );
  expect(patientRegistrationSchema.safeParse({ ...request, email: "invalid" }).success).toBe(false);
  expect(patientRegistrationSchema.safeParse({ ...request, phone: "invalid" }).success).toBe(false);
});
it("only matches potential duplicates with same normalised full name AND birth date", () => {
  expect(probableDuplicate(directory, " EXISTING   person ", "1990-03-01")).toBe(true);
  expect(probableDuplicate(directory, "Existing Person", "1991-03-01")).toBe(false);
  expect(probableDuplicate(directory, "Other Person", "1990-03-01")).toBe(false);
});
it("searches loaded patient records by name, ID, DOB and contacts", () => {
  const records: PortalWorkspace["patients"] = [
    {
      id: "one",
      name: "Fictional Patient",
      recordNumber: "PT-123",
      birthDate: "1995-04-12",
      phone: "+00 555 0101",
      email: "example@example.org",
      registration: "Pending",
      hasAccount: false,
    },
  ];
  for (const q of ["fictional", "pt-123", "1995-04", "555 0101", "example@example.org", ""])
    expect(searchPatients(records, q)).toEqual(records);
  expect(searchPatients(records, "missing")).toEqual([]);
});
it.each([
  { role: null },
  { role: "doctor" as const },
  { role: "patient" as const },
  { role: "management" as const },
  { fictional: false },
  { memberOrg: otherOrg },
])("rejects unauthorised/nonfictional registration: %j", async (options) => {
  const { db, rpc } = database(options);
  expect((await savePatientRegistration(db, "user", request)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it.each(["operations_staff", "administrator"] as const)(
  "registers with a server-generated record number as %s without email or portal account",
  async (role) => {
    const { db, rpc } = database({ role });
    const result = await savePatientRegistration(db, "user", request);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.patientId).toBe("new-id");
    expect(result.recordNumber).toMatch(/^PT-[0-9A-F]{16}$/);
    expect(rpc.mock.calls).toEqual([
      ["list_patient_directory", { p_organization_id: org }],
      [
        "register_patient",
        {
          p_organization_id: org,
          p_medical_record_number: result.recordNumber,
          p_full_name: request.name,
          p_dob: request.birthDate,
        },
      ],
    ]);
  },
);
it("passes optional contact details only when supplied", async () => {
  const { db, rpc } = database();
  expect(
    (
      await savePatientRegistration(db, "user", {
        ...request,
        gender: "Female",
        phone: "+00 555 0101",
        email: "example@example.org",
      })
    ).ok,
  ).toBe(true);
  expect(rpc).toHaveBeenLastCalledWith(
    "register_patient",
    expect.objectContaining({
      p_gender: "Female",
      p_phone: "+00 555 0101",
      p_email: "example@example.org",
    }),
  );
});
it(" rejects a future birth date before checking the directory", async () => {
  const { db, rpc } = database();
  expect(
    (await savePatientRegistration(db, "user", { ...request, birthDate: "2099-01-01" })).ok,
  ).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it.each([{ duplicate: true }, { directoryError: true }])(
  "does not create a new record when a duplicate check fails: %j",
  async (options) => {
    const { db, rpc } = database(options);
    expect((await savePatientRegistration(db, "user", request)).ok).toBe(false);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["list_patient_directory"]);
  },
);
it("does not report successful registration on a database error or expose internal details", async () => {
  const { db } = database({ registrationError: true });
  const result = await savePatientRegistration(db, "user", request);
  expect(result).toEqual({
    ok: false,
    error: "Patient could not be registered. Refresh the directory before trying again.",
  });
});
