import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ActionResult } from "./portal-types";
import { authorizedPortalRole } from "./portal-access.server";
import { visitRequest, visitRows, type VisitRow } from "./visit-actions";
import { canBook } from "./portal-appointments";
import { z } from "zod";

export async function runVisit(
  db: SupabaseClient<Database>,
  userId: string,
  input: unknown,
): Promise<ActionResult<{ rows: VisitRow[] }>> {
  const failed = {
    ok: false,
    error: "Unable to confirm this request. Refresh records before retrying.",
  } as const;
  const data = visitRequest.safeParse(input);
  if (!data.success) return failed;
  const { organizationId, ...action } = data.data;
  const role = await authorizedPortalRole(db, userId, organizationId);
  if (
    !role ||
    !canBook(role) ||
    (action.kind === "submit" && role !== "patient") ||
    (action.kind === "review" && role === "patient")
  )
    return failed;
  // Narrow the new RPC locally until the project regenerates its Supabase definitions.
  type VisitDb = {
    rpc(
      name: "sevanya_visits",
      args: { p_org: string; p_input: typeof action },
    ): PromiseLike<{ data: unknown; error: { code?: string } | null }>;
  };
  const result = await (db as unknown as VisitDb).rpc("sevanya_visits", {
    p_org: organizationId,
    p_input: action,
  });
  if (result.error?.code === "23P01")
    return {
      ok: false,
      error:
        "This slot conflicts with another appointment. Choose another time. Your original booking was kept.",
    };
  if (result.error?.code === "PGRST202")
    return {
      ok: false,
      error:
        "Visit features are not installed in this database. Ask your administrator to run the visit setup.",
    };
  if (result.error) return failed;
  if (action.kind !== "list")
    return z.object({ saved: z.literal(true) }).safeParse(result.data).success
      ? { ok: true, rows: [] }
      : failed;
  const rows = visitRows.safeParse(result.data);
  return rows.success ? { ok: true, rows: rows.data } : failed;
}
