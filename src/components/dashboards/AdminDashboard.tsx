import { ArrowRight, Building2, Network, Plug, Users } from "lucide-react";

import { SectionLink } from "@/components/layout/SectionLink";
import { ActivityTimeline } from "@/components/shared/ActivityTimeline";
import { IllustrativeLabel } from "@/components/shared/Labels";
import { MetricCard } from "@/components/shared/MetricCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  aiDrafts, auditLog, DEPARTMENTS, integrations, ORGANISATION, patients, practitioners, systemHealth,
} from "@/data/mock";

export function AdminDashboard() {
  const simulated = integrations.filter((i) => i.state === "Simulated").length;
  return (
    <>
      <PageHeader title="Administration overview" description={`${ORGANISATION.name} · ${ORGANISATION.note.toLowerCase()}`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Organisations" value={1} hint={ORGANISATION.id} icon={Building2} />
        <MetricCard label="Departments" value={DEPARTMENTS.length} hint={`${practitioners.length} practitioners`} icon={Network} />
        <MetricCard label="Sample records" value={patients.length} hint="Fictional patients" icon={Users} />
        <MetricCard label="Integrations" value={`${simulated} simulated`} hint={`${integrations.length - simulated} planned · 0 live`} icon={Plug} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <SectionCard
          title="Integration centre"
          description="No external systems are connected in this demo."
          className="lg:col-span-2"
          action={
            <Button asChild variant="ghost" size="sm">
              <SectionLink workspace="admin" section="integrations">
                Open <ArrowRight aria-hidden="true" />
              </SectionLink>
            </Button>
          }
        >
          <ul className="divide-y">
            {integrations.map((i) => (
              <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{i.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {i.category} · {i.lastRun}
                  </p>
                </div>
                <StatusBadge status={i.state} tone={i.state === "Simulated" ? "info" : "neutral"} />
              </li>
            ))}
          </ul>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="System health" action={<IllustrativeLabel>Simulated</IllustrativeLabel>}>
            <ul className="space-y-3">
              {systemHealth.map((s) => (
                <li key={s.name} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{s.name}</span>
                  <StatusBadge status={s.state} />
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="AI monitoring" description="Sample drafts in this demo.">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">Sample drafts</dt>
                <dd className="mt-1 text-xl font-semibold">{aiDrafts.length}</dd>
              </div>
              <div className="rounded-lg border p-3">
                <dt className="text-xs text-muted-foreground">Live AI models</dt>
                <dd className="mt-1 text-xl font-semibold">0</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Every draft requires human review before use.
            </p>
          </SectionCard>
        </div>
      </div>

      <div className="mt-6">
        <SectionCard title="Recent audit activity" description="Sample entries.">
          <ActivityTimeline
            items={auditLog.map((a) => ({ id: a.id, title: a.action, detail: `${a.actor} · ${a.id}`, time: a.time }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
