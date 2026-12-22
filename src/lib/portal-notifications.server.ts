import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "./portal-access.server";
import { loadPortal } from "./portal.server";
import { readPortalRecords } from "./portal-records.server";
import { loadPublishedVisitSummaries } from "./portal-documentation.server";
import {
  buildPatientReminders,
  reminderInput,
  type PatientReminderFeed,
} from "./portal-notifications";
import type { ActionResult } from "./portal-types";

type Db = SupabaseClient<Database>;
async function readLinked(db: Db, userId: string, org: string) {
  return readPortalRecords((from, to) =>
    db
      .from("patients")
      .select("id", { count: "exact" })
      .eq("organization_id", org)
      .eq("profile_id", userId)
      .order("id")
      .range(from, to),
  );
}
type Dependencies = {
  readWorkspace: typeof loadPortal;
  readLinked: typeof readLinked;
  readSummaries: typeof loadPublishedVisitSummaries;
  now: () => Date;
};
const defaults: Dependencies = {
  readWorkspace: loadPortal,
  readLinked,
  readSummaries: loadPublishedVisitSummaries,
  now: () => new Date(),
};
export async function loadPatientReminders(
  db: Db,
  userId: string,
  input: unknown,
  dependencies: Partial<Dependencies> = {},
): Promise<ActionResult<{ feed: PatientReminderFeed }>> {
  const valid = reminderInput.safeParse(input);
  const denied = { ok: false, error: "This account cannot access patient reminders." } as const;
  const unavailable = {
    ok: false,
    error: "Unable to verify your reminders. Refresh and try again.",
  } as const;
  if (!valid.success) return denied;
  const { organizationId } = valid.data;
  const deps = { ...defaults, ...dependencies };
  try {
    if ((await authorizedPortalRole(db, userId, organizationId)) !== "patient") return denied;
    const { workspace } = await deps.readWorkspace(db, userId, organizationId);
    if (
      !workspace ||
      workspace.organization.id !== organizationId ||
      !workspace.organization.isFictional ||
      workspace.role !== "patient"
    )
      return denied;
    const linked = await deps.readLinked(db, userId, organizationId);
    if (linked.rows.length !== linked.total) return unavailable;
    const ids = new Set(linked.rows.map((row) => row.id));
    if (workspace.patients.filter((p) => ids.has(p.id)).length !== ids.size) return unavailable;
    // Only the existence/publication time of a published summary and existence
    // of follow-up instructions are projected; no clinical content is returned.
    const published = ids.size
      ? await deps.readSummaries(db, userId, organizationId).catch(() => null)
      : { ok: true as const, summaries: [] };
    return {
      ok: true,
      feed: buildPatientReminders(
        workspace,
        ids,
        published?.ok ? published.summaries : null,
        deps.now(),
      ),
    };
  } catch {
    return unavailable;
  }
}
