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

import { runVisit } from "@/lib/visit-actions.server";
import { signedInWorkspace } from "@/lib/portal-navigation";
const routing = {
  kind: "reception",
  organizationId: org,
  version: hours.version,
  mode: "hybrid",
  timeout: 25,
  languages: ["English", "Telugu"],
  defaultLanguage: "Telugu",
  greetings: { English: "Hello", Telugu: "హలో", Hindi: "" },
  overflow: true,
  afterHours: true,
  languageSwitch: true,
  handover: true,
  callback: true,
};
it.each([5, 25, 120])("allows the administrator to save a %i second timeout", async (timeout) => {
  const { db, update, eq } = fixture();
  expect(await applyAdminChange(db, "me", { ...routing, timeout })).toEqual({ ok: true });
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({
      routing_mode: "hybrid",
      overflow_timeout_seconds: timeout,
      default_language: "Telugu",
      supported_languages: routing.languages,
      greetings: routing.greetings,
    }),
  );
  expect(eq).toHaveBeenCalledWith("updated_at", hours.version);
});
it.each([
  { timeout: 4 },
  { timeout: 121 },
  { timeout: 5.3 },
  { languages: [] },
  { languages: ["Telugu", "Telugu"] },
  { defaultLanguage: "Hindi" },
  { greetings: { ...routing.greetings, Hindi: "a".repeat(301) } },
])("rejects invalid settings %o", (patch) => {
  expect(adminChange.safeParse({ ...routing, ...patch }).success).toBe(false);
});
it.each(["administrator", "operations_staff", "patient", "management", "doctor"] as const)(
  "limits routing changes to admins for %s",
  async (role) => {
    const { db } = fixture({ role });
    expect(
      signedInWorkspace(role, "A", "Clinic").nav.some((n) => n.slug === "receptionist-settings"),
    ).toBe(role === "administrator");
    expect((await applyAdminChange(db, "me", routing)).ok).toBe(role === "administrator");
  },
);
const request = {
  organizationId: org,
  appointmentId: membership.membershipId,
  expectedStart: hours.version,
  version: hours.version,
};
it.each([
  ["patient", "review"],
  ["doctor", "submit"],
  ["administrator", "submit"],
  ["management", "list"],
  ["operations_staff", "submit"],
])("rejects %s for %s", async (role, kind) => {
  const { db, rpc } = fixture({ role });
  expect(
    (
      await runVisit(
        db,
        "me",
        kind === "list" ? { organizationId: org, kind } : { ...request, kind },
      )
    ).ok,
  ).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
it("does not report success on an empty database response", async () => {
  const { db, rpc } = fixture({ role: "patient" });
  expect((await runVisit(db, "me", { ...request, kind: "submit" })).ok).toBe(false);
  expect(rpc).toHaveBeenCalledTimes(1);
});
