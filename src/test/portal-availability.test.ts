import { expect, it, vi } from "vitest";
import { buildMonthAvailability } from "@/lib/portal-appointments";
import { readPortalAvailability } from "@/lib/portal-appointments.server";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

const clinic = {
  name: "Clinic",
  timezone: "Asia/Kolkata",
  opensAt: "09:00",
  closesAt: "10:00",
  workingDays: [1, 2, 3, 4, 5],
  languages: ["English"],
};
const now = new Date("2026-12-20T00:00:00Z");
const start = "2026-12-21T03:30:00.000Z";
const end = "2026-12-21T04:00:00.000Z";
const request = {
  organizationId: "hospital-a",
  practitionerId: "doctor-a",
  patientId: "patient-a",
  month: "2026-12",
};

it("blocks true overlaps, permits touching intervals, distinguishes closed and full dates", () => {
  const result = buildMonthAvailability(
    clinic,
    request.month,
    30,
    [
      { startsAt: start, endsAt: end },
      { startsAt: "2026-12-22T03:30:00Z", endsAt: "2026-12-22T04:30:00Z" },
    ],
    now,
  );
  const monday = result.days.find((d) => d.date === "2026-12-21");
  expect(monday?.state).toBe("limited");
  expect(monday?.slots.map((s) => s.available)).toEqual([false, true]);
  expect(result.days.find((d) => d.date === "2026-12-22")?.state).toBe("unavailable");
  expect(result.days.find((d) => d.date === "2026-12-26")?.state).toBe("closed");
  expect(result.days.find((d) => d.date === "2026-12-19")?.state).toBe("past");
});
it("blocks partially overlapping appointments from other duration lengths", () => {
  const result = buildMonthAvailability(
    clinic,
    request.month,
    30,
    [{ startsAt: "2026-12-21T03:45:00Z", endsAt: "2026-12-21T04:15:00Z" }],
    now,
  );
  expect(result.days.find((d) => d.date === "2026-12-21")?.slots.map((s) => s.available)).toEqual([
    false,
    false,
  ]);
});
it("handles invalid ranges and months without reporting free slots", () => {
  expect(() =>
    buildMonthAvailability(clinic, request.month, 30, [{ startsAt: "bad", endsAt: end }], now),
  ).toThrow();
  expect(buildMonthAvailability(clinic, "2025-12", 30, [], now).days).toEqual([]);
});
function database(
  role: "operations_staff" | "administrator" | "patient" | "doctor" | null = "operations_staff",
  partial = false,
  fictional = true,
) {
  const queries: { table: string; filters: Record<string, unknown> }[] = [];
  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {};
    const chain = {
      select: vi.fn((columns: string) => {
        filters["columns"] = columns;
        return chain;
      }),
      eq: vi.fn((key: string, value: unknown) => {
        filters[key] = value;
        return chain;
      }),
      not: vi.fn((key: string, operator: string, value: unknown) => {
        filters[key] = [operator, value];
        return chain;
      }),
      lt: vi.fn((key: string, value: unknown) => {
        filters[key + "<"] = value;
        return chain;
      }),
      gt: vi.fn((key: string, value: unknown) => {
        filters[key + ">"] = value;
        return chain;
      }),
      order: vi.fn(() => chain),
      maybeSingle: vi.fn(async () => {
        queries.push({ table, filters });
        const data =
          table === "organization_memberships" &&
          role &&
          filters["organization_id"] === "hospital-a" &&
          filters["profile_id"] === "user" &&
          filters["is_active"] === true
            ? { role }
            : table === "organizations"
              ? { is_fictional: fictional }
              : table === "clinic_settings"
                ? {
                    clinic_name: clinic.name,
                    timezone: clinic.timezone,
                    opens_at: clinic.opensAt,
                    closes_at: clinic.closesAt,
                    working_days: clinic.workingDays,
                    supported_languages: clinic.languages,
                  }
                : table === "practitioners"
                  ? { consultation_duration_minutes: 30 }
                  : null;
        return { data, error: null };
      }),
      range: vi.fn(async (offset: number) => {
        queries.push({ table, filters: { ...filters, offset } });
        return {
          data:
            offset === 0 && filters["practitioner_id"] === "doctor-a"
              ? [{ starts_at: start, ends_at: end }]
              : offset === 0 && filters["patient_id"] === "patient-a"
                ? [{ starts_at: "2026-12-21T04:00:00Z", ends_at: "2026-12-21T04:30:00Z" }]
                : [],
          count: partial ? 2 : 1,
          error: null,
        };
      }),
    };
    return chain;
  });
  return { db: { from } as unknown as SupabaseClient<Database>, queries };
}
it("reads only authorised clinic ranges for both patient and practitioner and returns no identities", async () => {
  const { db, queries } = database();
  const result = await readPortalAvailability(db, "user", request, now);
  expect(result.ok).toBe(true);
  if (!result.ok) throw Error("Unexpected denial");
  expect(result.days.find((d) => d.date === "2026-12-21")?.state).toBe("unavailable");
  const appointments = queries.filter((q) => q.table === "appointments");
  expect(appointments).toHaveLength(2);
  for (const q of appointments) {
    expect(q.filters).toMatchObject({
      organization_id: "hospital-a",
      columns: "starts_at, ends_at",
      status: ["in", "(cancelled,no_show)"],
    });
  }
  expect(appointments.some((q) => q.filters["patient_id"] === "patient-a")).toBe(true);
  expect(appointments.some((q) => q.filters["practitioner_id"] === "doctor-a")).toBe(true);
  expect(JSON.stringify(result)).not.toContain("patient-a");
  expect(JSON.stringify(result)).not.toContain("doctor-a");
});
it.each(["patient", "doctor", null] as const)(
  "denies partial or unauthorised roles: %s",
  async (role) => {
    const { db, queries } = database(role);
    expect((await readPortalAvailability(db, "user", request, now)).ok).toBe(false);
    expect(queries.some((q) => q.table === "appointments")).toBe(false);
  },
);
it("rejects a non-fictional or foreign organisation", async () => {
  const foreign = database();
  expect(
    (
      await readPortalAvailability(
        foreign.db,
        "user",
        { ...request, organizationId: "hospital-b" },
        now,
      )
    ).ok,
  ).toBe(false);
  const real = database("administrator", false, false);
  expect((await readPortalAvailability(real.db, "user", request, now)).ok).toBe(false);
  expect([...foreign.queries, ...real.queries].some((q) => q.table === "appointments")).toBe(false);
});
it("fails closed if a busy range query is incomplete", async () => {
  const { db } = database("operations_staff", true);
  expect((await readPortalAvailability(db, "user", request, now)).ok).toBe(false);
});
