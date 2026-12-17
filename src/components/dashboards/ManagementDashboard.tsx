import { CalendarDays, CalendarCheck, Clock, TriangleAlert, UserCheck } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import { DataTable } from "@/components/shared/DataTable";
import { IllustrativeLabel } from "@/components/shared/Labels";
import { MetricCard } from "@/components/shared/MetricCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import {
  ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  attendanceTrend, departmentPerformance, exceptions, followUpCompletion, waitByDepartment,
  weeklyAppointments,
} from "@/data/mock";

const trendConfig = {
  booked: { label: "Booked", color: "var(--chart-3)" },
  attended: { label: "Attended", color: "var(--chart-1)" },
  cancelled: { label: "Cancelled", color: "var(--chart-4)" },
} satisfies ChartConfig;
const waitConfig = { minutes: { label: "Average wait (min)", color: "var(--chart-1)" } } satisfies ChartConfig;
const attendanceConfig = { rate: { label: "Attendance rate (%)", color: "var(--chart-2)" } } satisfies ChartConfig;
const followUpConfig = {
  completed: { label: "Completed (%)", color: "var(--chart-1)" },
  overdue: { label: "Overdue (%)", color: "var(--chart-5)" },
} satisfies ChartConfig;

const chartClass = "aspect-auto h-64 w-full";

export function ManagementDashboard() {
  const latest = weeklyAppointments.at(-1);
  const latestRate = attendanceTrend.at(-1)?.rate ?? 0;
  const avgWait = Math.round(waitByDepartment.reduce((s, d) => s + d.minutes, 0) / waitByDepartment.length);
  const avgFollowUp = Math.round(followUpCompletion.reduce((s, d) => s + d.completed, 0) / followUpCompletion.length);

  return (
    <>
      <PageHeader
        title="Operational analytics"
        description="Northfield Health Network (fictional) · last 8 weeks"
        actions={<IllustrativeLabel>Illustrative data — not real performance</IllustrativeLabel>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Appointments (W50)" value={latest?.booked ?? 0} hint="Booked this week" icon={CalendarDays} />
        <MetricCard label="Attendance rate" value={`${latestRate}%`} hint="Attended of booked" icon={UserCheck} />
        <MetricCard label="Average wait" value={`${avgWait} min`} hint="Across departments" icon={Clock} />
        <MetricCard label="Follow-up completion" value={`${avgFollowUp}%`} hint="Completed on time" icon={CalendarCheck} />
        <MetricCard label="Open exceptions" value={exceptions.filter((e) => e.status !== "Resolved").length} hint="Workflow exceptions" icon={TriangleAlert} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Appointment trends" description="Booked, attended and cancelled per week.">
          <ChartContainer config={trendConfig} className={chartClass}>
            <LineChart data={weeklyAppointments}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="week" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} width={36} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Line dataKey="booked" stroke="var(--color-booked)" strokeWidth={2} dot={false} />
              <Line dataKey="attended" stroke="var(--color-attended)" strokeWidth={2} dot={false} />
              <Line dataKey="cancelled" stroke="var(--color-cancelled)" strokeWidth={2} dot={false} />
            </LineChart>
          </ChartContainer>
        </SectionCard>

        <SectionCard title="Waiting times" description="Average wait from check-in to consultation, by department.">
          <ChartContainer config={waitConfig} className={chartClass}>
            <BarChart data={waitByDepartment}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="department" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} width={28} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="minutes" fill="var(--color-minutes)" radius={4} maxBarSize={44} />
            </BarChart>
          </ChartContainer>
        </SectionCard>

        <SectionCard title="Attendance rate" description="Share of booked appointments attended per week.">
          <ChartContainer config={attendanceConfig} className={chartClass}>
            <AreaChart data={attendanceTrend}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="week" tickLine={false} axisLine={false} />
              <YAxis domain={[80, 100]} tickLine={false} axisLine={false} width={36} unit="%" />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area dataKey="rate" stroke="var(--color-rate)" fill="var(--color-rate)" fillOpacity={0.15} strokeWidth={2} />
            </AreaChart>
          </ChartContainer>
        </SectionCard>

        <SectionCard title="Follow-up completion" description="Completed versus overdue follow-ups, by department.">
          <ChartContainer config={followUpConfig} className={chartClass}>
            <BarChart data={followUpCompletion}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="department" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} width={36} unit="%" />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="completed" stackId="a" fill="var(--color-completed)" maxBarSize={44} />
              <Bar dataKey="overdue" stackId="a" fill="var(--color-overdue)" radius={[4, 4, 0, 0]} maxBarSize={44} />
            </BarChart>
          </ChartContainer>
        </SectionCard>
      </div>

      <div className="mt-6">
        <SectionCard title="Operational performance by department" description="Week 50, illustrative figures.">
          <DataTable
            rows={departmentPerformance}
            getKey={(r) => r.department}
            columns={[
              { key: "department", header: "Department", cell: (r) => <span className="font-medium">{r.department}</span> },
              { key: "appointments", header: "Appointments", cell: (r) => r.appointments },
              { key: "attendance", header: "Attendance", cell: (r) => r.attendance },
              { key: "wait", header: "Average wait", cell: (r) => r.avgWait },
              { key: "exceptions", header: "Open exceptions", cell: (r) => r.exceptions },
            ]}
          />
        </SectionCard>
      </div>
    </>
  );
}
