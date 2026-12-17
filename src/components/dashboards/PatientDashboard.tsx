import { Bell, CalendarCheck, CalendarDays, ClipboardCheck, ArrowRight } from "lucide-react";

import { SectionLink } from "@/components/layout/SectionLink";
import { AppointmentCard } from "@/components/shared/AppointmentCard";
import { MetricCard } from "@/components/shared/MetricCard";
import { NotificationPanel } from "@/components/shared/NotificationPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  followUps, getPatient, isUpcoming, notifications, PERSONA_PATIENT_ID, practitionerName,
} from "@/data/mock";
import { useDemoStore } from "@/lib/demo-store";
import { formatDate } from "@/lib/format";
import { getWorkspace } from "@/lib/workspaces";

const REGISTRATION_STEPS = ["Personal details", "Contact and caregiver", "Consent", "Visit questionnaire"];

export function PatientDashboard() {
  const { appointments } = useDemoStore();
  const patient = getPatient(PERSONA_PATIENT_ID);
  const upcoming = appointments
    .filter((a) => a.patientId === PERSONA_PATIENT_ID && isUpcoming(a))
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const next = upcoming.at(0);
  const myFollowUps = followUps.filter((f) => f.patientId === PERSONA_PATIENT_ID);
  const myNotifications = notifications.filter((n) => n.workspace === "patient");
  const quickActions = (getWorkspace("patient")?.nav ?? []).filter((n) =>
    ["appointments", "digital-registration", "documents", "messages"].includes(n.slug),
  );

  return (
    <>
      <PageHeader
        title={`Good morning, ${patient?.name.split(" ").at(0) ?? "there"}`}
        description="Here is what is coming up in your care."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Next appointment" value={next ? `${next.time}` : "None"} hint={next ? formatDate(next.date) : "Nothing booked"} icon={CalendarDays} />
        <MetricCard label="Registration" value={patient?.registration ?? "—"} hint="For today's visit" icon={ClipboardCheck} />
        <MetricCard label="Open follow-ups" value={myFollowUps.filter((f) => f.status !== "Completed").length} hint="Activities after your visits" icon={CalendarCheck} />
        <MetricCard label="Unread notifications" value={myNotifications.filter((n) => n.unread).length} hint="Reminders and updates" icon={Bell} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SectionCard
            title="Upcoming appointments"
            action={
              <Button asChild variant="ghost" size="sm">
                <SectionLink workspace="patient" section="appointments">
                  View all <ArrowRight aria-hidden="true" />
                </SectionLink>
              </Button>
            }
            contentClassName="space-y-3"
          >
            {upcoming.map((a) => (
              <AppointmentCard key={a.id} appointment={a} />
            ))}
            {upcoming.length === 0 && (
              <p className="text-sm text-muted-foreground">You have no upcoming appointments.</p>
            )}
          </SectionCard>

          <SectionCard title="Follow-up activities" description="Next steps agreed with your care team.">
            <ul className="divide-y">
              {myFollowUps.map((f) => (
                <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{f.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDate(f.due)} · {practitionerName(f.ownerId)}
                    </p>
                  </div>
                  <StatusBadge status={f.status} />
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="Registration status" description="Digital pre-registration for today's visit.">
            <Progress value={100} aria-label="Registration progress" className="h-2" />
            <ul className="mt-4 space-y-2">
              {REGISTRATION_STEPS.map((step) => (
                <li key={step} className="flex items-center justify-between gap-3 text-sm">
                  <span>{step}</span>
                  <StatusBadge status="Complete" />
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Quick actions">
            <div className="grid grid-cols-2 gap-2">
              {quickActions.map((action) => (
                <SectionLink
                  key={action.slug}
                  workspace="patient"
                  section={action.slug}
                  className="flex flex-col gap-2 rounded-lg border p-3 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-accent/50"
                >
                  <action.icon className="size-4 text-primary" aria-hidden="true" />
                  {action.label}
                </SectionLink>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Recent notifications">
            <NotificationPanel items={myNotifications.slice(0, 3)} compact />
          </SectionCard>
        </div>
      </div>
    </>
  );
}
