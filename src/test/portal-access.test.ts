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
      maybeSingle: vi.fn(() =>
        Promise.resolve({
          data: Array.isArray(selected) ? (selected[0] ?? null) : selected,
          error: null,
        }),
      ),
      then: (resolve: (data: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({ data: selected, error: null }).then(resolve),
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
