import { expect, it, vi } from "vitest";
import { adminChange } from "@/lib/portal-admin";
import { applyAdminChange } from "@/lib/portal-admin.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const org = "10000000-0000-4000-8000-000000000001";
const membership = {
  kind: "membership",
  organizationId: org,
  membershipId: "20000000-0000-4000-8000-000000000002",
  previousRole: "management",
  role: "operations_staff",
  active: true,
  previousActive: true,
};
const hours = {
  kind: "hours",
  organizationId: org,
  opens: "09:00",
  closes: "17:00",
  days: [1, 3],
  version: "2026-12-23T00:00:00+00:00",
};
function fixture(
  options: {
    role?: string;
    self?: boolean;
    fictional?: boolean;
    failed?: boolean;
    stale?: boolean;
  } = {},
) {
  const rpc = vi.fn(async () => ({ error: options.failed ? {} : null }));
  const update = vi.fn().mockReturnThis();
  const eq = vi.fn().mockReturnThis();
  const target = {
    profile_id: options.self ? "me" : "other",
    role: "management",
    is_active: !options.stale,
  };
  const member = vi
    .fn()
    .mockResolvedValueOnce({ data: { role: options.role ?? "administrator" } })
    .mockResolvedValueOnce({ data: target });
  const from = (table: string) => ({
    select: vi.fn().mockReturnThis(),
    eq,
    update,
    maybeSingle:
      table === "organizations"
        ? async () => ({ data: { is_fictional: options.fictional ?? true } })
        : member,
    single: async () => ({ data: options.failed ? null : { organization_id: org } }),
  });
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, rpc, update, eq };
}
it.each([{ role: "management" }, { fictional: false }])(
  "refuses writes outside an authorized test organisation %o",
  async (opts) => {
    for (const input of [membership, hours]) {
      const { db, rpc, update } = fixture(opts);
      expect((await applyAdminChange(db, "me", input)).ok).toBe(false);
      expect(rpc).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    }
  },
);
it.each([{ self: true }, { stale: true }])(
  "refuses self or stale membership edits %o",
  async (opts) => {
    const { db, rpc } = fixture(opts);
    expect((await applyAdminChange(db, "me", membership)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  },
);
it("blocks linked role conversion but permits a status change", () => {
  for (const role of ["patient", "doctor"]) {
    expect(adminChange.safeParse({ ...membership, role }).success).toBe(false);
    expect(adminChange.safeParse({ ...membership, previousRole: role }).success).toBe(false);
    expect(
      adminChange.safeParse({ ...membership, role, previousRole: role, active: false }).success,
    ).toBe(true);
  }
});
it("uses the existing membership RPC with a scoped target", async () => {
  const { db, rpc, eq } = fixture();
  expect((await applyAdminChange(db, "me", membership)).ok).toBe(true);
  expect(eq).toHaveBeenCalledWith("organization_id", org);
  expect(eq).toHaveBeenCalledWith("id", membership.membershipId);
  expect(rpc).toHaveBeenCalledWith("set_membership", {
    p_membership_id: membership.membershipId,
    p_role: membership.role,
    p_is_active: true,
  });
});
it("only updates the expected clinic version and allowed fields", async () => {
  const { db, update, eq } = fixture();
  expect((await applyAdminChange(db, "me", hours)).ok).toBe(true);
  expect(eq).toHaveBeenCalledWith("updated_at", hours.version);
  expect(update).toHaveBeenCalledWith({
    opens_at: "09:00",
    closes_at: "17:00",
    working_days: [1, 3],
  });
});
it("does not claim success when the RPC fails or no clinic row is returned", async () => {
  for (const input of [membership, hours])
    expect((await applyAdminChange(fixture({ failed: true }).db, "me", input)).ok).toBe(false);
});
it("rejects invalid hours, extra fields and invalid working days", () => {
  for (const invalid of [
    { opens: "17:00" },
    { closes: "24:00" },
    { days: [] },
    { days: [5, 5] },
    { days: [7] },
    { timezone: "UTC" },
  ])
    expect(adminChange.safeParse({ ...hours, ...invalid }).success).toBe(false);
});
