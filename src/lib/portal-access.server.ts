import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { AppRole } from "./portal-types";

type Db = SupabaseClient<Database>;

// Use the signed-in caller's client; never use a service key or trust a client-supplied role.
// Keep this prototype fictional even though the underlying database supports other organisations.
export async function authorizedPortalRole(
  db: Db,
  userId: string,
  org: string,
): Promise<AppRole | null> {
  const [membership, organization] = await Promise.all([
    db
      .from("organization_memberships")
      .select("role")
      .eq("organization_id", org)
      .eq("profile_id", userId)
      .eq("is_active", true)
      .maybeSingle(),
    db.from("organizations").select("is_fictional").eq("id", org).maybeSingle(),
  ]);
  if (membership.error || organization.error || !organization.data?.is_fictional) return null;
  return membership.data?.role ?? null;
}
