import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, CalendarDays, ClipboardList, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { getPortalPatientReminders } from "@/lib/portal.functions";
import type { ActionResult, PortalWorkspace } from "@/lib/portal-types";
import type { PatientReminderFeed, PatientReminderService } from "@/lib/portal-notifications";

const loadReminders: PatientReminderService = (organizationId) =>
  getPortalPatientReminders({ data: { organizationId } });
export function PortalPatientNotifications({
  workspace,
  load = loadReminders,
}: {
  workspace: PortalWorkspace;
  load?: PatientReminderService;
}) {
  if (workspace.role !== "patient" || !workspace.organization.isFictional) return null;
  return <ReminderInbox key={workspace.organization.id} workspace={workspace} load={load} />;
}
function ReminderInbox({
  workspace,
  load,
}: {
  workspace: PortalWorkspace;
  load: PatientReminderService;
}) {
  const [result, setResult] = useState<ActionResult<{ feed: PatientReminderFeed }> | null>(null);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState<"all" | "visit" | "care">("all");
  useEffect(() => {
    let current = true;
    setResult(null);
    load(workspace.organization.id)
      .then((r) => {
        if (current) setResult(r);
      })
      .catch(() => {
        if (current) setResult({ ok: false, error: "Unable to load reminders." });
      });
    return () => {
      current = false;
    };
  }, [workspace, load, revision]);
  const feed = result?.ok ? result.feed : null;
  const items = feed?.items.filter((item) => filter === "all" || item.category === filter) ?? [];
  function refresh() {
    setResult(null);
    setRevision((r) => r + 1);
  }
  return (
    <SectionCard
      title="Your reminders"
      description="Upcoming visits through the next 7 days, active visit statuses, registration and summaries published in the last 30 days."
      action={
        <Button variant="outline" size="sm" onClick={refresh} disabled={result === null}>
          <RefreshCw aria-hidden="true" /> Refresh reminders
        </Button>
      }
      contentClassName="space-y-4"
    >
      <p className="text-sm text-muted-foreground">
        These reminders reflect saved records and update when refreshed. No SMS, email or push
        notifications are sent.
      </p>
      <div className="flex flex-wrap gap-2" aria-label="Filter reminders">
        {(
          [
            ["all", "All reminders"],
            ["visit", "Appointments"],
            ["care", "Care updates"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            variant={filter === value ? "default" : "outline"}
            size="sm"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {result === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading reminders…
        </p>
      ) : !result.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      ) : (
        <>
          {feed?.partial && (
            <p role="status" className="text-sm text-muted-foreground">
              Only a limited set of reminders could be displayed. Open the source sections for
              additional records.
            </p>
          )}
          {feed?.summariesUnavailable && (
            <p role="status" className="text-sm text-muted-foreground">
              Published summary reminders are temporarily unavailable. Other reminders are shown.
            </p>
          )}
          {feed && (
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {items.length} matching reminders · {feed.items.length} loaded
            </p>
          )}
          {items.length === 0 ? (
            <div className="flex gap-3 items-center rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              <Bell className="size-5 shrink-0" aria-hidden="true" />
              No matching reminders in the loaded records.
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const Icon = item.category === "visit" ? CalendarDays : ClipboardList;
                return (
                  <div key={item.key} className="flex gap-3 rounded-lg border bg-card p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{item.title}</p>
                        {item.status && <StatusBadge status={item.status} />}
                      </div>
                      <p className="text-sm text-muted-foreground break-words">{item.detail}</p>
                      {item.date && <p className="text-sm text-muted-foreground">{item.date}</p>}
                      <Link
                        to="/portal"
                        search={{ section: item.section }}
                        className="inline-block text-sm font-medium text-primary underline underline-offset-2"
                      >
                        Open related records
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </SectionCard>
  );
}
