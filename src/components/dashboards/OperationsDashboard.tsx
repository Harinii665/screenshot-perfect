import { CalendarDays, MessagesSquare, TriangleAlert, UserCheck, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { IllustrativeLabel } from "@/components/shared/Labels";
import { MetricCard } from "@/components/shared/MetricCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  ACTIVE_QUEUE, DEMO_TODAY, enquiries, exceptions, hourlyFlow, patientName, practitionerName,
} from "@/data/mock";
import { useDemoStore } from "@/lib/demo-store";
import { formatDate } from "@/lib/format";

const flowConfig = {
  arrivals: { label: "Arrivals", color: "var(--chart-1)" },
  completed: { label: "Completed visits", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function OperationsDashboard() {
  const { appointments } = useDemoStore();
  const today = appointments.filter((a) => a.date === DEMO_TODAY);
  const queue = today.filter((a) => ACTIVE_QUEUE.includes(a.status));
  const openEnquiries = enquiries.filter((e) => e.status !== "Resolved");
  const openExceptions = exceptions.filter((e) => e.status !== "Resolved");

  return (
    <>
      <PageHeader title="Operations overview" description={`${formatDate(DEMO_TODAY)} · all departments`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Appointments today" value={today.length} hint={`${today.filter((a) => a.status === "Cancelled").length} cancelled`} icon={CalendarDays} />
        <MetricCard label="Check-ins" value={today.filter((a) => !["Scheduled", "Confirmed", "Cancelled", "No-show"].includes(a.status)).length} hint="Arrived so far" icon={UserCheck} />
        <MetricCard label="Waiting patients" value={queue.filter((a) => a.status !== "In consultation").length} hint="In the queue now" icon={Users} />
        <MetricCard label="Open enquiries" value={openEnquiries.length} hint="Across all channels" icon={MessagesSquare} />
        <MetricCard label="Exceptions" value={openExceptions.length} hint="Need attention" icon={TriangleAlert} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <SectionCard title="Patient flow" description="Arrivals and completed visits by hour." action={<IllustrativeLabel />} className="lg:col-span-2">
          <ChartContainer config={flowConfig} className="aspect-auto h-64 w-full">
            <BarChart data={hourlyFlow} barGap={4}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="hour" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="arrivals" fill="var(--color-arrivals)" radius={4} />
              <Bar dataKey="completed" fill="var(--color-completed)" radius={4} />
            </BarChart>
          </ChartContainer>
        </SectionCard>

        <SectionCard title="Queue now">
          <ul className="space-y-3">
            {queue.map((a) => (
              <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{patientName(a.patientId)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {a.queueToken ?? "—"} · {practitionerName(a.practitionerId)}
                  </p>
                </div>
                <StatusBadge status={a.status} />
              </li>
            ))}
            {queue.length === 0 && <li className="text-sm text-muted-foreground">The queue is empty.</li>}
          </ul>
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Enquiries">
          <ul className="divide-y">
            {enquiries.map((e) => (
              <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{e.topic}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {e.from} · {e.channel} · {e.received}
                  </p>
                </div>
                <StatusBadge status={e.status} />
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Operational exceptions">
          <ul className="divide-y">
            {openExceptions.map((e) => (
              <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{e.type}</p>
                  <p className="truncate text-xs text-muted-foreground">{e.detail}</p>
                </div>
                <StatusBadge status={`${e.severity}`} />
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </>
  );
}
