import { Link } from "@tanstack/react-router";
import { CalendarDays, ListTodo, Microscope, Users } from "lucide-react";
import { useState } from "react";

import { MetricCard } from "@/components/shared/MetricCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TaskCard } from "@/components/shared/TaskCard";
import {
  DEMO_TODAY, diagnostics, patientName, PERSONA_PRACTITIONER_ID, tasks,
} from "@/data/mock";
import { useDemoStore } from "@/lib/demo-store";
import { formatDate } from "@/lib/format";

function PatientLink({ id }: { id: string }) {
  return (
    <Link
      to="/app/$workspace/$section/$itemId"
      params={{ workspace: "clinical", section: "patients", itemId: id }}
      className="truncate text-sm font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
    >
      {patientName(id)}
    </Link>
  );
}

export function ClinicalDashboard() {
  const { appointments } = useDemoStore();
  const [done, setDone] = useState<string[]>([]);
  const today = appointments
    .filter((a) => a.practitionerId === PERSONA_PRACTITIONER_ID && a.date === DEMO_TODAY)
    .sort((a, b) => a.time.localeCompare(b.time));
  const waiting = today.filter((a) => a.status === "Waiting" || a.status === "Checked in");
  const myTasks = tasks.filter((t) => t.workspace === "clinical");
  const reviews = diagnostics.filter(
    (d) => d.orderedById === PERSONA_PRACTITIONER_ID && d.status === "Awaiting review",
  );
  const toggle = (id: string) =>
    setDone((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <>
      <PageHeader title="Today's clinic" description={`${formatDate(DEMO_TODAY)} · General Medicine · Room 2`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Today's appointments" value={today.length} hint={`${today.filter((a) => a.status === "Completed").length} completed`} icon={CalendarDays} />
        <MetricCard label="Waiting patients" value={waiting.length} hint="Checked in or waiting" icon={Users} />
        <MetricCard label="Assigned activities" value={myTasks.length - done.length} hint="Open tasks" icon={ListTodo} />
        <MetricCard label="Pending reviews" value={reviews.length} hint="Diagnostic results" icon={Microscope} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <SectionCard title="Today's appointments" className="lg:col-span-2">
          <ul className="divide-y">
            {today.map((a) => (
              <li key={a.id} className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className="font-mono text-sm text-muted-foreground">{a.time}</span>
                <div className="min-w-0">
                  <PatientLink id={a.patientId} />
                  <p className="truncate text-xs text-muted-foreground">
                    {a.type} · {a.patientId}
                  </p>
                </div>
                <StatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="Waiting patients">
            {waiting.length === 0 ? (
              <p className="text-sm text-muted-foreground">No patients are waiting.</p>
            ) : (
              <ul className="space-y-3">
                {waiting.map((a) => (
                  <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <div className="min-w-0">
                      <PatientLink id={a.patientId} />
                      <p className="text-xs text-muted-foreground">
                        Token {a.queueToken ?? "—"} · waiting {a.waitMins ?? 0} min
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Pending reviews" description="Diagnostic results awaiting your review.">
            <ul className="space-y-3">
              {reviews.map((d) => (
                <li key={d.id} className="min-w-0">
                  <p className="truncate text-sm font-medium">{d.test}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {patientName(d.patientId)} · {d.id} · ordered {formatDate(d.ordered, false)}
                  </p>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      </div>

      <div className="mt-6">
        <SectionCard title="Assigned activities">
          <div className="grid gap-3 md:grid-cols-2">
            {myTasks.slice(0, 4).map((t) => (
              <TaskCard key={t.id} task={t} done={done.includes(t.id)} onToggle={toggle} />
            ))}
          </div>
        </SectionCard>
      </div>
    </>
  );
}
