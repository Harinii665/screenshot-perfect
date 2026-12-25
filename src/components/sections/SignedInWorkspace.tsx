import { range7, type Activity as Metrics7 } from "@/lib/activity7";
import { useCare, field as filterStyle } from "@/lib/use-continuity";
import { clinicDate as localDay } from "@/lib/portal-appointments";
import { Entry, Insights, Returns, Inbox } from "./Continuity";
import { Timeline, DoctorReports } from "./ChartFiles";
import { isVisitToday } from "@/lib/portal-visit";
import { VisitPanel } from "./VisitPanel";
import { MemberControl, HoursControl, ReceptionControl } from "./PortalAdminControls";
import { isUpcomingAppointment } from "@/lib/portal-appointment-search";
import { getPortal } from "@/lib/portal.functions";
import { useState, useEffect } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import {
  Activity,
  Bell,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  PhoneCall,
  RefreshCw,
  Stethoscope,
  Users,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { MetricCard } from "@/components/shared/MetricCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { initials } from "@/lib/format";
import { activePortalSection, signedInWorkspace } from "@/lib/portal-navigation";
import { ROLE_WORKSPACE, type PortalData, type PortalWorkspace } from "@/lib/portal-types";
import { InvitationAcceptance, InvitePanel } from "./PortalInvitations";
import { PortalAppointments } from "./PortalAppointments";
import { PortalRegistration } from "./PortalRegistration";
import { PortalVisitFlow } from "./PortalVisitFlow";
import { PortalConsultations } from "./PortalConsultations";
import { PortalVisitHistory } from "./PortalVisitHistory";
import { PortalClinicalDocumentation } from "./PortalClinicalDocumentation";
import { PortalPatientNotifications } from "./PortalPatientNotifications";
import { PortalPatientAssistant } from "./PortalPatientAssistant";
import { PortalPatientSummaries } from "./PortalPatientSummaries";
import { DemoDocuments } from "./DemoDocuments";
import {
  getPortalClinicalNote,
  savePortalClinicalNote,
  publishPortalClinicalNote,
  organizePortalClinicalDraft,
  getPortalPreVisitHighlights,
} from "@/lib/portal.functions";
import type { ClinicalAssistantService } from "@/lib/portal-ai";
import type { ClinicalDocumentationService } from "@/lib/portal-documentation";
import { PortalPreVisitOverview } from "./PortalPreVisitOverview";
import { PortalCallCentre, PortalCallbacks } from "./PortalCallCentre";
import { PortalPasswordSettings } from "./PortalPasswordSettings";

const clinicalDocumentationService: ClinicalDocumentationService = {
  load: (data) => getPortalClinicalNote({ data }),
  saveDraft: (data) => savePortalClinicalNote({ data }),
  publish: (data) => publishPortalClinicalNote({ data }),
};

const clinicalAssistant: ClinicalAssistantService = (data) => organizePortalClinicalDraft({ data });
const preVisitService = {
  select: (data: { organizationId: string; patientId: string }) =>
    getPortalPreVisitHighlights({ data }),
};

type W = PortalWorkspace;
type Appointment = W["appointments"][number];

const title = (s: string) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ") : "Unknown";
const time = (value: string, w: W) =>
  new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: w.clinic?.timezone ?? "Asia/Kolkata",
  });

export function SignedInWorkspace({
  data,
  workspace: w,
  onSync,
  refresh,
  switchOrganisation,
  acceptRefresh,
  signOut,
  authError,
}: {
  data: PortalData;
  workspace: W;
  onSync?: (data: PortalData) => void;
  refresh: () => void;
  switchOrganisation: (id: string) => void;
  acceptRefresh: () => void;
  signOut: () => Promise<void>;
  authError: string;
}) {
  const search = useSearch({ from: "/portal" });
  const name = data.profile.name || data.profile.email;
  const workspace = signedInWorkspace(w.role, name, w.organization.name);
  const section = activePortalSection(workspace, search.section);
  const [failedSection, setFailedSection] = useState("");
  const organizationId = w.organization.id;
  useEffect(() => {
    if (
      !onSync ||
      ![
        "visit-status",
        "visit-history",
        "queue-centre",
        "check-in",
        "consultations",
        "appointments",
      ].includes(section)
    )
      return;
    let active = true,
      pending = false;
    async function sync() {
      if (!active || pending || document.hidden) return;
      pending = true;
      try {
        const next = await getPortal({ data: { organizationId } });
        if (!active) return;
        if (
          next.profile.id !== data.profile.id ||
          next.workspace?.organization.id !== organizationId ||
          next.workspace.role !== w.role
        ) {
          active = false;
          refresh();
          return;
        }
        setFailedSection("");
        onSync?.(next);
      } catch {
        if (active) setFailedSection(section);
      } finally {
        pending = false;
      }
    }
    const timer = window.setInterval(sync, 15000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [section, organizationId, w.role, data.profile.id, onSync, refresh]);
  const navigation = workspace.nav.find((n) => n.slug === section)!;

  return (
    <SidebarProvider>
      <AppSidebar workspace={workspace} portal={{ section }} />
      <SidebarInset className="min-w-0 bg-background">
        <div className="flex items-center justify-center gap-2 border-b border-warning/25 bg-warning/10 px-4 py-1.5 text-center text-xs text-warning">
          <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
          <p>
            <strong>Private test workspace</strong> — fictional records only. Public demo data is
            separate.
          </p>
        </div>
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2 sm:px-4 sm:min-h-14">
          <SidebarTrigger aria-label="Toggle navigation" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {workspace.name} <span className="text-muted-foreground">/ {navigation.label}</span>
            </p>
            <p className="truncate text-xs text-muted-foreground">{w.organization.name}</p>
          </div>
          {data.memberships.length > 1 && (
            <label className="flex min-w-0 max-w-full items-center gap-1">
              <span className="sr-only">Switch organisation</span>
              <select
                className="max-w-44 truncate rounded-md border bg-background p-2 text-xs sm:max-w-60"
                aria-label="Switch organisation"
                value={w.organization.id}
                onChange={(e) => switchOrganisation(e.target.value)}
              >
                {data.memberships.map((m) => (
                  <option key={m.organizationId} value={m.organizationId}>
                    {m.name} · {ROLE_WORKSPACE[m.role]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Avatar className="size-8">
            <AvatarFallback className="bg-primary text-xs text-primary-foreground">
              {initials(name)}
            </AvatarFallback>
          </Avatar>
          <div className="hidden max-w-44 leading-tight lg:block">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{workspace.name}</p>
          </div>
          <Button variant="outline" size="sm" onClick={signOut}>
            Sign out
          </Button>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {authError && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {authError}
            </p>
          )}
          <PageHeader
            title={section ? navigation.label : workspace.name}
            description={
              section
                ? sectionDescription(section)
                : w.organization.name + " · " + (w.clinic?.name ?? "Clinic not configured")
            }
            actions={
              section !== "medical-documents" && section !== "document-review" ? (
                <Button variant="outline" size="sm" onClick={refresh}>
                  <RefreshCw aria-hidden="true" /> Refresh records
                </Button>
              ) : undefined
            }
          />
          {failedSection && failedSection === section && (
            <p role="status">Visit details may be out of date. Retrying automatically.</p>
          )}
          <PortalSection
            key={data.profile.id + ":" + w.organization.id + ":" + w.role + ":" + section}
            section={section}
            w={w}
            data={data}
            refresh={refresh}
            acceptRefresh={acceptRefresh}
          />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function sectionDescription(section: string) {
  const descriptions: Record<string, string> = {
    appointments: "Appointments saved in this organisation's database.",
    "follow-ups": "Track scheduled and completed follow-up appointments.",
    schedule: "Your authorised consultation schedule.",
    patients: "Review assigned patient records and their saved visit history.",
    "visit-history": "Review your saved appointment history.",
    "ai-assistant": "Ask about your linked records and clinic information.",
    "medical-documents":
      "Extract text, review fictional documents and prepare a local handoff file.",
    "document-review": "Review fictional documents or import a local patient review file.",
    notifications: "Review appointment reminders and care updates in your portal.",
    "pre-visit-overview":
      "Review available registration and appointment information before consultations.",
    "patient-directory": "Patient records in this organisation.",
    registration:
      "Find, register and verify patients; optionally invite them to the patient portal.",
    "digital-registration": "Your recorded registration status.",
    "check-in": "Check in arriving patients and issue a saved queue token.",
    "queue-centre": "Review issued queue tokens and manage waiting patients.",
    consultations: "Review assigned arrivals, start and complete consultations.",
    documentation:
      "Save consultation notes and review patient-facing summaries before publication.",
    "visit-status": "Follow the saved status of your upcoming and active visits.",
    "call-centre": "Test the voice receptionist, save calls and manage callback requests.",
    enquiries: "Manage saved callback requests.",
    organisations: "Your current authorised organisation and clinic.",
    users: "Manage invitations and review organisation membership.",
    "roles-permissions": "Review the roles available within this organisation.",
    practitioners: "Practitioners in this organisation.",
    "scheduling-policies": "Current clinic hours, working days and supported languages.",
    "receptionist-settings":
      "Set call routing, languages and greetings for new calls in this organisation.",
    "audit-logs": "Recent administrative and workflow events for this organisation.",
    "appointment-analytics": "Appointment totals and status breakdown.",
    "patient-flow-analytics": "Visit statuses and patient counts.",
    "call-analytics": "Simulated call outcomes and open callbacks.",
  };
  return descriptions[section];
}

function PortalSection({
  section,
  w,
  data,
  refresh,
  acceptRefresh,
}: {
  section: string;
  w: W;
  data: PortalData;
  refresh: () => void;
  acceptRefresh: () => void;
}) {
  if (section === "")
    return (
      <div className="space-y-4">
        <Dashboard w={w} />
        {w.role === "management" && <Insights w={w} />}
        {w.role === "operations_staff" && <Inbox w={w} refresh={refresh} />}
        {w.role === "patient" && <Returns w={w} refresh={refresh} reminders />}
      </div>
    );
  if (w.role === "administrator") {
    if (section === "appointments") return <AppointmentList w={w} appointments={w.appointments} />;
    if (section === "patient-directory") return <PatientList w={w} />;
    if (section === "call-centre")
      return (
        <div className="space-y-4">
          <SectionCard title="Call history · read only">
            {w.calls.map((c) => (
              <p className="border-b py-2" key={c.id}>
                {new Date(c.startedAt).toLocaleString()} · {c.category} · {c.language} ·{" "}
                {c.outcome ?? c.status}
              </p>
            ))}
            {!w.calls.length && "No calls loaded."}
          </SectionCard>
          <CallbackList w={w} />
        </div>
      );
  }
  if (section === "appointments") return <PortalAppointments workspace={w} refresh={refresh} />;
  if (section === "follow-ups")
    return (
      <div className="space-y-4">
        <Returns w={w} refresh={refresh} />
        <PortalAppointments workspace={w} refresh={refresh} mode="follow-ups" />
      </div>
    );
  if (section === "schedule") return <AppointmentList w={w} appointments={w.appointments} />;
  if (section === "pre-visit-overview")
    return <PortalPreVisitOverview workspace={w} service={preVisitService} />;
  if (section === "patients") return <PortalVisitHistory workspace={w} />;
  if (section === "visit-history" && w.role === "patient")
    return (
      <div className="space-y-4">
        <PortalVisitHistory workspace={w} />
        <PortalPatientSummaries workspace={w} />
      </div>
    );
  if (section === "documentation" && w.role === "doctor")
    return (
      <PortalClinicalDocumentation
        workspace={w}
        service={clinicalDocumentationService}
        assistant={clinicalAssistant}
      />
    );
  if (section === "medical-documents" && w.role === "patient")
    return (
      <div className="space-y-4">
        <DemoDocuments mode="patient" workspace={w} />
        {w.patients.map((p) => (
          <Timeline key={p.id} w={w} patient={p.id} />
        ))}
      </div>
    );
  if (section === "document-review" && w.role === "doctor")
    return (
      <>
        <DoctorReports w={w} />
        <DemoDocuments mode="clinician" />
      </>
    );
  if (section === "ai-assistant" && w.role === "patient")
    return <PortalPatientAssistant workspace={w} />;
  if (section === "notifications" && w.role === "patient")
    return (
      <div className="space-y-4">
        <Returns w={w} refresh={refresh} reminders />
        <PortalPatientNotifications workspace={w} />
      </div>
    );
  if (section === "receptionist-settings" && w.role === "administrator")
    return (
      <div className="space-y-4" key={w.organization.id + w.clinic?.version}>
        <ReceptionControl w={w} refresh={refresh} />
        <HoursControl w={w} refresh={refresh} />
      </div>
    );
  if (section === "digital-registration")
    return (
      <div className="space-y-4">
        <PatientList w={w} />
        <VisitPanel w={w} refresh={refresh} />
      </div>
    );
  if (section === "patient-directory")
    return (
      <div className="space-y-4">
        <VisitPanel w={w} refresh={refresh} />
        <PortalRegistration workspace={w} refresh={refresh} />
      </div>
    );
  if (section === "registration")
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <VisitPanel w={w} refresh={refresh} />
          <PortalRegistration workspace={w} refresh={refresh} />
          <details className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer font-medium">
              Assist with a fictional document
            </summary>
            <DemoDocuments mode="patient" workspace={w} />
          </details>
        </div>
        <InvitePanel workspace={w} refresh={refresh} />
      </div>
    );
  if (section === "check-in" || section === "queue-centre")
    return (
      <div className="space-y-4">
        <PortalVisitFlow workspace={w} refresh={refresh} mode={section} />
        {section === "check-in" && w.role === "operations_staff" && (
          <Entry w={w} refresh={refresh} />
        )}
      </div>
    );
  if (section === "consultations") return <PortalConsultations workspace={w} refresh={refresh} />;
  if (section === "visit-status")
    return (
      <div className="space-y-4">
        <VisitPanel w={w} refresh={refresh} queue />
        <Entry w={w} refresh={refresh} />
        <AppointmentList
          w={w}
          appointments={w.appointments.filter(
            (a) =>
              ["checked_in", "waiting", "in_consultation"].includes(a.status) ||
              isUpcomingAppointment(a, new Date()) ||
              (["scheduled", "confirmed"].includes(a.status) &&
                isVisitToday(a, w.clinic?.timezone ?? "Asia/Kolkata")),
          )}
          heading="Upcoming and active visits"
        />
        <AppointmentList
          w={w}
          appointments={w.appointments.filter((a) => a.status === "completed").slice(0, 10)}
          heading="Recently completed visits"
        />
      </div>
    );
  if (section === "call-centre") return <PortalCallCentre workspace={w} refresh={refresh} />;
  if (section === "enquiries")
    return (
      <div className="space-y-4">
        <Inbox w={w} refresh={refresh} />
        <PortalCallbacks workspace={w} refresh={refresh} />
      </div>
    );
  if (section === "organisations" || section === "scheduling-policies")
    return (
      <div className="space-y-4">
        {section === "scheduling-policies" && (
          <HoursControl key={w.clinic?.version} w={w} refresh={refresh} />
        )}
        <Clinic w={w} scheduling={section === "scheduling-policies"} />
      </div>
    );
  if (section === "practitioners") return <Practitioners w={w} />;
  if (section === "users")
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <Members w={w} refresh={refresh} />
        <InvitePanel workspace={w} refresh={refresh} />
      </div>
    );
  if (section === "roles-permissions")
    return (
      <SectionCard
        title="Organisation roles"
        description="Fixed roles and their available workspace sections. This is a navigation overview, not a complete database permission matrix."
      >
        <div className="space-y-4">
          {(Object.keys(ROLE_WORKSPACE) as W["role"][]).map((role) => (
            <div key={role} className="space-y-2 border-b pb-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{ROLE_WORKSPACE[role]}</span>
                <StatusBadge
                  status={w.members.filter((m) => m.role === role && m.isActive).length + " active"}
                  tone="neutral"
                />
              </div>
              <details>
                <summary className="cursor-pointer text-primary">View available sections</summary>
                <ul className="mt-2 grid gap-1 text-muted-foreground sm:grid-cols-2">
                  {signedInWorkspace(role, "", w.organization.name).nav.map((n) => (
                    <li key={n.slug}>{n.label}</li>
                  ))}
                </ul>
              </details>
            </div>
          ))}
        </div>
      </SectionCard>
    );
  if (section === "audit-logs") return <Audit w={w} />;
  if (section.endsWith("-analytics")) return <Analytics w={w} section={section} />;
  // Account pages preserve invitation acceptance for authorised users in every role.
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Your account">
        <p className="font-medium">{data.profile.name}</p>
        <p className="text-sm text-muted-foreground">{data.profile.email}</p>
        <p className="mt-3 text-sm">
          {ROLE_WORKSPACE[w.role]} · {w.organization.name}
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/app/$workspace" params={{ workspace: "patient" }}>
            Explore public demo separately
          </Link>
        </Button>
      </SectionCard>
      <InvitationAcceptance refresh={acceptRefresh} />
      <PortalPasswordSettings
        key={data.profile.id}
        userId={data.profile.id}
        email={data.profile.email}
      />
    </div>
  );
}

function Dashboard({ w }: { w: W }) {
  const staff = w.role === "operations_staff" || w.role === "administrator";
  const workspace = signedInWorkspace(w.role, "", w.organization.name);
  const now = new Date();
  const active = (a: Appointment) =>
    ["checked_in", "waiting", "in_consultation"].includes(a.status);
  const next = w.appointments
    .filter((a) => active(a) || isUpcomingAppointment(a, now))
    .sort(
      (a, b) =>
        Number(active(b)) - Number(active(a)) || Date.parse(a.startsAt) - Date.parse(b.startsAt),
    )
    .slice(0, 5);
  const shortcuts = workspace.nav
    .filter((n) => n.slug && !["account", "profile-settings", "settings"].includes(n.slug))
    .filter(
      (item, index) =>
        index < 4 ||
        [
          "medical-documents",
          "document-review",
          "documentation",
          "call-centre",
          "enquiries",
          "scheduling-policies",
        ].includes(item.slug),
    );
  return (
    <div className="space-y-5">
      {w.analytics ? (
        <Analytics w={w} section="dashboard" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Visible appointments"
            value={w.appointments.length}
            icon={CalendarDays}
          />
          <MetricCard
            label={w.role === "patient" ? "Your linked records" : "Visible patients"}
            value={w.patients.length}
            icon={Users}
          />
          <MetricCard label="Practitioners" value={w.practitioners.length} icon={Stethoscope} />
          <MetricCard
            label={staff ? "Open callbacks" : "Active visits"}
            value={
              staff
                ? (w.openCallbackTotal ??
                  w.callbacks.filter((c) => ["pending", "assigned"].includes(c.status)).length)
                : w.appointments.filter((a) =>
                    ["checked_in", "waiting", "in_consultation"].includes(a.status),
                  ).length
            }
            icon={staff ? PhoneCall : Activity}
          />
        </div>
      )}
      {w.role === "patient" && (
        <Link
          to="/portal"
          search={{ section: "notifications" }}
          className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm hover:border-primary/40"
        >
          <Bell className="size-5 text-primary shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">Review your reminders</p>
            <p className="text-muted-foreground">Upcoming visits, registration and care updates</p>
          </div>
          <span className="ml-auto text-primary font-medium">View</span>
        </Link>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {shortcuts.map((n) => (
          <Link
            key={n.slug}
            to="/portal"
            search={{ section: n.slug }}
            className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm font-medium hover:border-primary/40"
          >
            <n.icon className="size-5 text-primary" />
            {n.label}
          </Link>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Clinic w={w} />
        {w.role !== "management" ? (
          <AppointmentList w={w} appointments={next} heading="Active and upcoming visits" compact />
        ) : (
          <Practitioners w={w} />
        )}
      </div>
      {staff && <CallbackList w={w} />}
    </div>
  );
}

function Empty({ children }: { children: string }) {
  return (
    <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{children}</p>
  );
}
const filterField = "w-full rounded-md border bg-background p-2.5 text-sm";

function Clinic({ w, scheduling = false }: { w: W; scheduling?: boolean }) {
  return (
    <SectionCard
      title={scheduling ? "Current scheduling configuration" : w.organization.name}
      description={
        scheduling
          ? "Saved hours used for appointment booking."
          : "Organisation details · read-only"
      }
    >
      <div className="space-y-3 text-sm">
        {!scheduling && (
          <p>
            <strong>Clinic:</strong> {w.clinic?.name ?? "No clinic loaded"}
          </p>
        )}
        {w.clinic && (
          <>
            <p>
              <strong>Opening hours:</strong> {w.clinic.opensAt}–{w.clinic.closesAt}
            </p>
            <p>
              <strong>Timezone:</strong> {w.clinic.timezone}
            </p>
            <p>
              <strong>Working days:</strong>{" "}
              {w.clinic.workingDays
                .map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d])
                .join(", ")}
            </p>
            <p>
              <strong>Languages:</strong> {w.clinic.languages.join(", ")}
            </p>
          </>
        )}
        {scheduling && (
          <div className="space-y-2 border-t pt-3">
            <p className="font-medium">Practitioner appointment durations</p>
            {w.practitioners.length ? (
              <ul className="divide-y">
                {w.practitioners.map((p) => (
                  <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{p.name}</span>
                    <span>
                      {p.durationMinutes} min ·{" "}
                      {!p.isActive ? "Inactive" : p.isBookable ? "Bookable" : "Not bookable"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No practitioner settings loaded.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Practitioner durations are shown for reference.
            </p>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
function Practitioners({ w }: { w: W }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const practitioners = w.practitioners.filter(
    (p) =>
      [p.name, p.specialty].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())) &&
      (filter === "all" ||
        (filter === "active" && p.isActive) ||
        (filter === "inactive" && !p.isActive) ||
        (filter === "bookable" && p.isActive && p.isBookable)),
  );
  return (
    <SectionCard
      title="Practitioners"
      description="Search loaded practitioners and view their current booking settings."
    >
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          aria-label="Search practitioners"
          className={filterField}
          placeholder="Name or specialty"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Practitioner status"
          className={filterField}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="bookable">Bookable</option>
        </select>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {practitioners.length} of {w.practitioners.length} loaded practitioners
      </p>
      {practitioners.length ? (
        <ul className="divide-y text-sm">
          {practitioners.map((p) => (
            <li key={p.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{p.name}</p>
                <StatusBadge
                  status={p.isActive ? "Active" : "Inactive"}
                  tone={p.isActive ? "success" : "neutral"}
                />
              </div>
              <p className="text-muted-foreground">{p.specialty}</p>
              <p className="text-xs text-muted-foreground">
                {p.isActive && p.isBookable ? "Bookable" : "Not bookable"} · {p.durationMinutes} min
                · {p.hasAccount ? "Account linked" : "No account linked"}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No matching practitioners.</Empty>
      )}
    </SectionCard>
  );
}
function PatientList({ w }: { w: W }) {
  return (
    <SectionCard title={w.role === "patient" ? "Your patient record" : "Patient directory"}>
      {w.patients.length ? (
        <ul className="divide-y text-sm">
          {w.patients.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.recordNumber}</p>
              </div>
              <StatusBadge status={p.registration} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No authorised patient records.</Empty>
      )}
    </SectionCard>
  );
}
function AppointmentList({
  w,
  appointments,
  heading = "Appointments",
  compact = false,
}: {
  w: W;
  appointments: Appointment[];
  heading?: string;
  compact?: boolean;
}) {
  return (
    <SectionCard
      title={heading}
      description={
        compact
          ? "Up to five loaded visits, active first. " +
            ((w.appointmentsTotal ?? 0) > w.appointments.length
              ? "Only part of the schedule is loaded."
              : "")
          : "Saved appointment and visit status."
      }
    >
      {appointments.length ? (
        <ul className="space-y-2">
          {appointments.map((a) => (
            <li key={a.id} className="rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium">{a.type}</p>
                <StatusBadge status={title(a.status)} />
              </div>
              <p className="text-muted-foreground">
                {a.patientName} · {a.practitionerName}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {time(a.startsAt, w)} · {a.location}
              </p>
              {a.queueToken && (
                <p className="mt-2 text-sm font-medium">Queue token: {a.queueToken}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No matching authorised appointments.</Empty>
      )}
    </SectionCard>
  );
}
function CallbackList({ w }: { w: W }) {
  const open = w.callbacks.filter((c) => ["pending", "assigned"].includes(c.status));
  return (
    <SectionCard title="Callback requests" description="Up to five open requests.">
      <Link
        className="text-sm text-primary underline"
        to="/portal"
        search={{ section: w.role === "administrator" ? "call-centre" : "enquiries" }}
      >
        {w.role === "administrator" ? "View call history" : "Manage callbacks"}
      </Link>
      {open.length ? (
        <ul className="divide-y text-sm">
          {open.slice(0, 5).map((c) => (
            <li key={c.id} className="space-y-1 py-3">
              <div className="flex justify-between gap-2">
                <p className="font-medium">{c.callerName}</p>
                <StatusBadge status={title(c.status)} />
              </div>
              {c.reason && <p className="text-muted-foreground">{c.reason}</p>}
              {c.preferredTime && (
                <p className="text-xs text-muted-foreground">{c.preferredTime}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No open callback requests.</Empty>
      )}
    </SectionCard>
  );
}
function Members({ w, refresh }: { w: W; refresh: () => void }) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const members = w.members.filter(
    (m) =>
      [m.name, m.email].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())) &&
      (role === "all" || m.role === role) &&
      (status === "all" || (status === "active" ? m.isActive : !m.isActive)),
  );
  return (
    <SectionCard title="Organisation members" description="Existing membership assignments.">
      <div className="space-y-2">
        <input
          aria-label="Search members"
          className={filterField}
          placeholder="Name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            aria-label="Member role"
            className={filterField}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="all">All roles</option>
            {Object.entries(ROLE_WORKSPACE).map(([key, name]) => (
              <option value={key} key={key}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Member status"
            className={filterField}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {members.length} of {w.members.length} loaded members
      </p>
      {members.length ? (
        <ul className="divide-y text-sm">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="font-medium break-words">{m.name || m.email}</p>
                {m.name && <p className="break-words text-xs text-muted-foreground">{m.email}</p>}
                <p className="text-muted-foreground">{ROLE_WORKSPACE[m.role]}</p>
              </div>
              <StatusBadge
                status={m.isActive ? "Active" : "Inactive"}
                tone={m.isActive ? "success" : "neutral"}
              />
              <MemberControl key={m.role + String(m.isActive)} w={w} member={m} refresh={refresh} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No matching members.</Empty>
      )}
    </SectionCard>
  );
}
function Audit({ w }: { w: W }) {
  return (
    <SectionCard title="Audit trail">
      {w.audit.length ? (
        <ul className="divide-y text-sm">
          {w.audit.map((a) => (
            <li key={a.id} className="py-3">
              <p className="font-medium">{a.action}</p>
              <p className="text-xs text-muted-foreground">
                {time(a.createdAt, w)} · {a.resource}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No recorded audit events.</Empty>
      )}
    </SectionCard>
  );
}
function Breakdown({ heading, values }: { heading: string; values: Record<string, number> }) {
  const total = Object.values(values).reduce((a, b) => a + b, 0);
  return (
    <SectionCard title={heading}>
      {total ? (
        <div className="space-y-3">
          {Object.entries(values).map(([key, value]) => (
            <div key={key}>
              <div className="mb-1 flex justify-between text-sm">
                <span>{title(key)}</span>
                <strong>
                  {value} · {((100 * value) / total).toFixed(1)}%
                </strong>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: (100 * value) / total + "%" }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty>No recorded activity.</Empty>
      )}
    </SectionCard>
  );
}
function Analytics({ w, section }: { w: W; section: string }) {
  const a = w.analytics;
  if (!a) return <Empty>No authorised analytics.</Empty>;
  if (section !== "dashboard")
    return <PeriodAnalytics key={section + w.organization.id} w={w} section={section} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Appointments" value={a.appointmentsTotal} icon={CalendarDays} />
      <MetricCard label="Registered patients" value={a.registeredPatients} icon={Users} />
      <MetricCard label="Active practitioners" value={a.activePractitioners} icon={Stethoscope} />
      <MetricCard label="Open callbacks" value={a.openCallbacks} icon={PhoneCall} />
    </div>
  );
}

function PeriodAnalytics({ w, section }: { w: W; section: string }) {
  const today = localDay(new Date(), w.clinic?.timezone ?? "Asia/Kolkata");
  const [period, set] = useState("all"),
    [start, setStart] = useState(today),
    [end, setEnd] = useState(today);
  const { from, to, invalid } = range7(period, today, start, end);
  const { data: m, error } = useCare<Metrics7>(w, "analytics7", undefined, from, to, invalid);
  const calls = section === "call-analytics",
    flow = section === "patient-flow-analytics";
  const counts = m?.statuses ?? {},
    missed = counts["no_show"] ?? 0,
    completed = counts["completed"] ?? 0;
  const pct = (n: number, d: number) => (d ? Number(((100 * n) / d).toFixed(1)) + "%" : "—");
  const monthly = !from || !to || Date.parse(to) - Date.parse(from) > 92 * 86400000;
  const rows = (m?.trend ?? []).filter((r) => (calls ? r.calls : r.appointments));
  const maximum = rows.reduce((a, r) => Math.max(a, calls ? r.calls : r.appointments), 1);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label>
          Period{" "}
          <select className={filterStyle} value={period} onChange={(e) => set(e.target.value)}>
            <option value="all">All saved dates</option>
            <option value="day">Today</option>
            <option value="week">Last 7 days</option>
            <option value="month">This month to date</option>
            <option value="custom">Custom range</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              From{" "}
              <input
                type="date"
                className={filterStyle}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              Through{" "}
              <input
                type="date"
                className={filterStyle}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </>
        )}
        <span>
          {w.clinic?.timezone} · {calls ? "Call start date" : "Visit date"}
          {flow ? " and follow-up due date" : ""}
        </span>
      </div>
      {invalid ? (
        <p role="alert">Enter a valid start and end date in order.</p>
      ) : !m ? (
        <p role="status">{error || "Loading activity…"}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {calls ? (
              <>
                <MetricCard
                  label="Calls"
                  value={m.calls}
                  hint={m.browser + " browser simulations included"}
                  icon={PhoneCall}
                />
                <MetricCard
                  label="Missed"
                  value={m.missed}
                  hint={pct(m.missed, m.calls) + " of calls"}
                  icon={Activity}
                />
                <MetricCard
                  label="Booking conversion"
                  value={pct(m.bookings, m.enquiries)}
                  hint={m.bookings + " of " + m.enquiries + " browser booking enquiries"}
                  icon={CalendarDays}
                />
                <MetricCard
                  label="Open callbacks now"
                  value={m.open}
                  hint="All dates"
                  icon={ClipboardList}
                />
              </>
            ) : flow ? (
              <>
                <MetricCard
                  label="Waiting or checked in"
                  value={(counts["waiting"] ?? 0) + (counts["checked_in"] ?? 0)}
                  hint="Saved visit statuses in this period"
                  icon={Users}
                />
                <MetricCard
                  label="In consultation"
                  value={counts["in_consultation"] ?? 0}
                  icon={Activity}
                />
                <MetricCard
                  label="Mean check-in to consultation"
                  value={m.wait === null ? "No measured visits" : m.wait + " min"}
                  hint={m.measured + " visits with both timestamps"}
                  icon={Activity}
                />
                <MetricCard
                  label="Repeat patients"
                  value={pct(m.returning, m.seen)}
                  hint={
                    m.returning +
                    " of " +
                    m.seen +
                    " patients had multiple completed visits in this period"
                  }
                  icon={Users}
                />
              </>
            ) : (
              <>
                <MetricCard label="Appointments" value={m.appointments} icon={CalendarDays} />
                <MetricCard
                  label="No-show rate"
                  value={pct(missed, completed + missed)}
                  hint="Among completed visits and no-shows only."
                  icon={Activity}
                />
              </>
            )}
          </div>
          {flow ? (
            <Breakdown heading="Follow-ups by current status · due in period" values={m.plans} />
          ) : calls ? (
            <Breakdown heading="Call outcomes" values={m.outcomes} />
          ) : (
            <Breakdown heading="Appointment statuses" values={counts} />
          )}
          <SectionCard title={(monthly ? "Monthly" : "Daily") + " activity"}>
            <p className="mb-3 text-sm text-muted-foreground">
              {calls ? "Calls / missed" : "Appointments / completed"} · Dark segment shows{" "}
              {calls ? "missed calls" : "completed visits"}. Only periods with activity appear.
            </p>
            <div className="max-h-80 space-y-3 overflow-auto">
              {!rows.length && <p>No recorded activity.</p>}
              {rows.map((r) => {
                const total = calls ? r.calls : r.appointments,
                  n = calls ? r.missed : r.completed;
                return (
                  <div key={r.day} className="flex items-center gap-3 text-sm tabular-nums">
                    <span className="w-24">{monthly ? r.day.slice(0, 7) : r.day}</span>
                    <div className="flex-1">
                      <div
                        className="h-4 rounded bg-teal-200"
                        style={{ width: (100 * total) / maximum + "%" }}
                      >
                        <div
                          className="h-full rounded bg-teal-800"
                          style={{ width: (100 * n) / total + "%" }}
                        />
                      </div>
                    </div>
                    <strong>
                      {total} / {n}
                    </strong>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}
