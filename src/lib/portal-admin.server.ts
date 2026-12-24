import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ActionResult } from "./portal-types";
import { authorizedPortalRole } from "./portal-access.server";
import { adminChange } from "./portal-admin";

export async function applyAdminChange(
  db: SupabaseClient<Database>,
  userId: string,
  input: unknown,
): Promise<ActionResult> {
  const parsed = adminChange.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Invalid change. Check the settings and try again." };
  const change = parsed.data;
  const org = change.organizationId;
  const failed = {
    ok: false,
    error:
      "Change not confirmed. Refresh records and check access and current values before retrying.",
  } as const;
  if ((await authorizedPortalRole(db, userId, org)) !== "administrator") return failed;
  if (change.kind === "reception") {
    const saved = await db
      .from("clinic_settings")
      .update({
        routing_mode: change.mode,
        overflow_timeout_seconds: change.timeout,
        supported_languages: change.languages,
        default_language: change.defaultLanguage,
        greetings: change.greetings,
        overflow_enabled: change.overflow,
        after_hours_enabled: change.afterHours,
        staff_handover_enabled: change.handover,
        callback_enabled: change.callback,
        language_switch_enabled: change.languageSwitch,
      })
      .eq("organization_id", org)
      .eq("updated_at", change.version)
      .select("organization_id")
      .single();
    return saved.error || saved.data?.organization_id !== org ? failed : { ok: true };
  }
  if (change.kind === "hours") {
    const saved = await db
      .from("clinic_settings")
      .update({
        opens_at: change.opens,
        closes_at: change.closes,
        working_days: [...change.days].sort((a, b) => a - b),
      })
      .eq("organization_id", org)
      .eq("updated_at", change.version)
      .select("organization_id")
      .single();
    return saved.error || saved.data?.organization_id !== org ? failed : { ok: true };
  }
  // The RPC also enforces administrator access, self-edit and record-link restrictions.
  const target = await db
    .from("organization_memberships")
    .select("profile_id, role, is_active")
    .eq("organization_id", org)
    .eq("id", change.membershipId)
    .maybeSingle();
  if (
    target.error ||
    !target.data ||
    target.data.profile_id === userId ||
    target.data.role !== change.previousRole ||
    target.data.is_active !== change.previousActive
  )
    return failed;
  const result = await db.rpc("set_membership", {
    p_membership_id: change.membershipId,
    p_role: change.role,
    p_is_active: change.active,
  });
  return result.error ? failed : { ok: true };
}
