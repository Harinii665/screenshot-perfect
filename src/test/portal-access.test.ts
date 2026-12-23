import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { loadPortal } from "@/lib/portal.server";

const userId = "20000000-0000-4000-8000-000000000010";
const hospitalA = "10000000-0000-4000-8000-000000000001";
const hospitalB = "10000000-0000-4000-8000-000000000002";

// Mock database results at the server reader boundary. Live database RLS tests are separate.
function database(memberships: { organization_id: string; role: string }[], fictional = true) {
  const from = vi.fn((table: string) => {
    const response =
      table === "profiles"
        ? { id: userId, email: "test@example.org", full_name: "Test User" }
        : table === "organization_memberships"
          ? memberships
          : table === "organizations"
            ? [
                { id: hospitalA, name: "Hospital A", is_fictional: fictional },
                { id: hospitalB, name: "Hospital B", is_fictional: true },
              ].filter((o) => memberships.some((m) => m.organization_id === o.id))
            : [];
    let selected: unknown = response;
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((key: string, value: string) => {
        if (table === "organizations" && key === "id")
          selected = (response as { id: string }[]).filter((o) => o.id === value);
        return chain;
      }),
      in: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      range: vi.fn(() => chain),
      maybeSingle: vi.fn(() =>
        Promise.resolve({
          data: Array.isArray(selected) ? (selected[0] ?? null) : selected,
          error: null,
        }),
      ),
      then: (resolve: (data: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({
          data: selected,
          error: null,
          count: Array.isArray(selected) ? selected.length : 0,
        }).then(resolve),
    };
    return chain;
  });
  return { db: { from } as unknown as SupabaseClient<Database>, from };
}
it("denies an explicitly requested organisation without an active membership before querying clinical records", async () => {
  const { db, from } = database([{ organization_id: hospitalA, role: "patient" }]);
  await expect(loadPortal(db, userId, hospitalB)).rejects.toThrow("Organisation not available");
  expect(from.mock.calls.map((c) => c[0])).toEqual([
    "profiles",
    "organization_memberships",
    "organizations",
  ]);
});
it("returns no workspace for an account with no membership", async () => {
  const { db, from } = database([]);
  const data = await loadPortal(db, userId);
  expect(data.workspace).toBeNull();
  expect(data.memberships).toEqual([]);
  expect(from.mock.calls.map((c) => c[0])).toEqual(["profiles", "organization_memberships"]);
});
it("excludes nonfictional organisations from this test deployment", async () => {
  const { db, from } = database([{ organization_id: hospitalA, role: "patient" }], false);
  const data = await loadPortal(db, userId);
  expect(data.workspace).toBeNull();
  expect(data.memberships).toEqual([]);
  expect(from.mock.calls.map((c) => c[0])).toEqual([
    "profiles",
    "organization_memberships",
    "organizations",
  ]);
});
it("loads the explicitly selected organisation and its assigned role", async () => {
  const { db, from } = database([
    { organization_id: hospitalA, role: "patient" },
    { organization_id: hospitalB, role: "doctor" },
  ]);
  const data = await loadPortal(db, userId, hospitalB);
  expect(data.workspace?.organization.id).toBe(hospitalB);
  expect(data.workspace?.role).toBe("doctor");
  expect(data.memberships.map((m) => m.organizationId)).toEqual([hospitalA, hospitalB]);
  expect(from.mock.calls.map((c) => c[0])).not.toContain("audit_logs");
});

it("loads the receptionist's saved patient IDs and actual departments without a direct patient-table read", async () => {
  const patient = {
    id: "patient-a",
    medical_record_number: "PT-202",
    full_name: "Arjun Test",
    phone: null,
    email: null,
    registration_status: "pending",
    has_account: false,
    dob: "2000-08-12",
  };
  const records = Array.from({ length: 520 }, (_, i) => ({
    id: "appointment-" + i,
    starts_at: "2026-12-22T04:00:00Z",
    appointment_type: "Consultation",
    status: "confirmed",
    location: "Room 1",
    patient_id: patient.id,
    practitioner_id: "doctor-a",
    department_id: "department-a",
    queue_token: i === 519 ? "Q-021" : null,
    queue_date: i === 519 ? "2026-12-22" : null,
  }));
  const pages: [number, number][] = [];
  function query(result: unknown, recordTable = false) {
    let selected = result;
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      in: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      range: vi.fn((from: number, to: number) => {
        if (recordTable) pages.push([from, to]);
        selected = Array.isArray(result) ? result.slice(from, to + 1) : result;
        return chain;
      }),
      maybeSingle: vi.fn(async () => ({
        data: Array.isArray(selected) ? (selected[0] ?? null) : selected,
        error: null,
      })),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({
          data: selected,
          count: Array.isArray(result) ? result.length : 0,
          error: null,
        }).then(resolve),
    };
    return chain;
  }
  const tables: Record<string, unknown> = {
    profiles: { id: userId, full_name: "Receptionist", email: "staff@example.org" },
    organization_memberships: [{ organization_id: hospitalA, role: "operations_staff" }],
    organizations: [{ id: hospitalA, name: "Hospital A", is_fictional: true }],
    clinic_settings: null,
    departments: [{ id: "department-a", name: "General Medicine" }],
    practitioners: [
      {
        id: "doctor-a",
        display_name: "Dr. Elena",
        specialty: "GP",
        profile_id: null,
        is_active: true,
        is_bookable: true,
        consultation_duration_minutes: 30,
      },
    ],
    appointments: records,
  };
  const old = { id: "old", status: "pending" };
  const recent = { id: "recent", status: "assigned" };
  let reads = 0;
  const from = vi.fn((table: string) => {
    if (table === "callback_requests") return query(reads++ === 0 ? [recent] : [old, recent]);
    return query(tables[table] ?? [], table === "appointments");
  });
  const rpc = vi.fn(() => query([patient]));
  const db = { from, rpc } as unknown as SupabaseClient<Database>;
  const result = await loadPortal(db, userId);
  expect(rpc).toHaveBeenCalledWith(
    "list_patient_directory",
    { p_organization_id: hospitalA },
    { count: "exact" },
  );
  expect(from).not.toHaveBeenCalledWith("patients");
  expect(result.workspace?.openCallbackTotal).toBe(2);
  expect(result.workspace?.callbacks.map((c) => c.id)).toEqual(["old", "recent"]);
  expect(result.workspace?.appointmentsTotal).toBe(520);
  expect(result.workspace?.appointments).toHaveLength(520);
  expect(pages).toEqual([
    [0, 499],
    [500, 999],
  ]);
  expect(result.workspace?.appointments[519]).toMatchObject({
    patientName: "Arjun Test",
    patientRecordNumber: "PT-202",
    patientId: "patient-a",
    queueToken: "Q-021",
    queueDate: "2026-12-22",
    practitionerName: "Dr. Elena",
    practitionerId: "doctor-a",
    departmentId: "department-a",
    departmentName: "General Medicine",
  });
});

// Deliberately return the supplied rows even when filters are passed. These
// tests exercise the independent response checks, not a simulation of RLS.
function clinicalDb(
  role: "patient" | "doctor",
  patientRows: unknown[],
  appointmentRows: unknown[],
) {
  const filters: [string, string, unknown][] = [];
  const patients = patientRows;
  const tables: Record<string, unknown> = {
    profiles: { id: userId, full_name: "Test user", email: "test@example.org" },
    organization_memberships: [{ organization_id: hospitalA, role }],
    organizations: [{ id: hospitalA, name: "Fictional Hospital", is_fictional: true }],
    clinic_settings: null,
    practitioners: [
      {
        id: "own-doctor",
        display_name: "Own doctor",
        specialty: "GP",
        profile_id: userId,
        is_active: true,
        is_bookable: true,
        consultation_duration_minutes: 30,
      },
      {
        id: "other-doctor",
        display_name: "Other doctor",
        specialty: "GP",
        profile_id: "other",
        is_active: true,
        is_bookable: true,
        consultation_duration_minutes: 30,
      },
      {
        id: "inactive-doctor",
        display_name: "Inactive doctor",
        specialty: "GP",
        profile_id: userId,
        is_active: false,
        is_bookable: false,
        consultation_duration_minutes: 30,
      },
    ],
    patients,
    appointments: appointmentRows,
  };
  const from = vi.fn((table: string) => {
    const data = tables[table] ?? [];
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((key: string, value: unknown) => {
        filters.push([table, key, value]);
        return chain;
      }),
      in: vi.fn((key: string, value: unknown) => {
        filters.push([table, key, value]);
        return chain;
      }),
      order: vi.fn(() => chain),
      range: vi.fn(() => chain),
      maybeSingle: vi.fn(async () => ({
        data: Array.isArray(data) ? (data[0] ?? null) : data,
        error: null,
      })),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data, count: Array.isArray(data) ? data.length : 0, error: null }).then(
          resolve,
        ),
    };
    return chain;
  });
  return { db: { from } as unknown as SupabaseClient<Database>, filters, from };
}
const ownPatientRow = {
  id: "own-patient",
  full_name: "Own patient",
  medical_record_number: "PT-OWN",
  phone: null,
  email: null,
  registration_status: "Complete",
  profile_id: userId,
};
const otherPatientRow = {
  ...ownPatientRow,
  id: "other-patient",
  full_name: "Other secret",
  profile_id: "other",
};
const visitRow = {
  id: "own-visit",
  patient_id: ownPatientRow.id,
  practitioner_id: "own-doctor",
  starts_at: "2026-12-22T04:30:00Z",
  appointment_type: "Consultation",
  status: "scheduled",
  location: "Room 1",
  department_id: "dept",
  queue_token: null,
  queue_date: null,
};
it("scopes signed-in patient records and visits to the authenticated profile", async () => {
  const { db, filters } = clinicalDb("patient", [ownPatientRow], [visitRow]);
  const r = await loadPortal(db, userId);
  expect(filters).toContainEqual(["patients", "profile_id", userId]);
  expect(filters).toContainEqual(["appointments", "patient_id", [ownPatientRow.id]]);
  expect(r.workspace?.patients).toHaveLength(1);
  expect(r.workspace?.appointments).toHaveLength(1);
});
it("fails closed when the database unexpectedly returns another patient's profile", async () => {
  const { db, from } = clinicalDb("patient", [ownPatientRow, otherPatientRow], []);
  await expect(loadPortal(db, userId)).rejects.toThrow("Your workspace could not be loaded");
  expect(from).not.toHaveBeenCalledWith("appointments");
});
it("fails closed when the database unexpectedly returns another patient's visit", async () => {
  const { db } = clinicalDb(
    "patient",
    [ownPatientRow],
    [{ ...visitRow, patient_id: otherPatientRow.id }],
  );
  await expect(loadPortal(db, userId)).rejects.toThrow("Your workspace could not be loaded");
});
it("does not request appointments for an unlinked patient account", async () => {
  const { db, from } = clinicalDb("patient", [], [visitRow]);
  expect((await loadPortal(db, userId)).workspace?.appointments).toEqual([]);
  expect(from).not.toHaveBeenCalledWith("appointments");
});
it("scopes doctors to active linked practitioner IDs and loaded assigned patients", async () => {
  const { db, filters } = clinicalDb("doctor", [ownPatientRow, otherPatientRow], [visitRow]);
  const r = await loadPortal(db, userId);
  expect(filters).toContainEqual(["appointments", "practitioner_id", ["own-doctor"]]);
  expect(r.workspace?.patients.map((p) => p.id)).toEqual([ownPatientRow.id]);
  expect(r.workspace?.patientsTotal).toBe(1);
  expect(r.workspace?.appointments).toHaveLength(1);
});
it.each(["other-doctor", "inactive-doctor"])(
  "denies visits for unassigned/inactive practitioner %s",
  async (practitioner_id) => {
    const { db } = clinicalDb("doctor", [ownPatientRow], [{ ...visitRow, practitioner_id }]);
    await expect(loadPortal(db, userId)).rejects.toThrow("Your workspace could not be loaded");
  },
);
