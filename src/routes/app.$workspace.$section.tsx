import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";

import { ReceptionSettingsScreen, ReceptionCallScreen, ReceptionAnalyticsScreen } from "@/components/sections/Receptionist";
import { AppointmentWorkspace } from "@/components/sections/AppointmentBooking";
import { VisitRegistration, CheckInScreen, PatientVisitStatus, QueueScreen, ClinicalSchedule, PatientFlowAnalytics } from "@/components/sections/VisitFlow";
import { ClinicalSummaries, ClinicalDocumentation, PatientHealthRecords } from "@/components/sections/Clinical";
import { DemoDocuments } from "@/components/sections/DemoDocuments";
import { PlannedSection } from "@/components/sections/PlannedSection";
import { getNavItem, getWorkspace } from "@/lib/workspaces";

export const Route = createFileRoute("/app/$workspace/$section")({
  validateSearch: z.object({ q: z.string().optional(), status: z.string().optional() }),
  beforeLoad: ({ params }) => {
    const workspace = getWorkspace(params.workspace);
    if (!workspace || !params.section || !getNavItem(workspace, params.section)) throw notFound();
  },
  component: SectionPage,
});

function SectionPage() {
  const { workspace: id, section } = Route.useParams();
  const workspace = getWorkspace(id);
  const nav = workspace ? getNavItem(workspace, section) : undefined;
  if (!workspace || !nav) return null;
  if (id === "admin" && section === "receptionist-settings") return <ReceptionSettingsScreen />;
  if (id === "management" && section === "call-analytics") return <ReceptionAnalyticsScreen />;
  if (id === "patient" && section === "voice-receptionist") return <ReceptionCallScreen staff={false} />;
  if (id === "operations" && section === "call-centre") return <ReceptionCallScreen staff />;
  if ((id === "patient" || id === "operations") && section === "appointments") return <AppointmentWorkspace staff={id === "operations"} />;
  if (id === "patient" && section === "digital-registration") return <VisitRegistration staff={false}/>;
  if (id === "operations" && section === "registration") return <VisitRegistration staff/>;
  if (id === "operations" && section === "check-in") return <CheckInScreen/>;
  if (id === "patient" && section === "visit-status") return <PatientVisitStatus/>;
  if (id === "operations" && section === "queue-centre") return <QueueScreen clinical={false}/>;
  if (id === "clinical" && section === "consultations") return <QueueScreen clinical/>;
  if (id === "clinical" && section === "ai-patient-summaries") return <ClinicalSummaries/>;
  if (id === "clinical" && section === "documentation") return <ClinicalDocumentation/>;
  if (id === "patient" && section === "documents") return <DemoDocuments/>;
  if (id === "patient" && section === "health-records") return <PatientHealthRecords/>;
  if (id === "clinical" && section === "schedule") return <ClinicalSchedule/>;
  if (id === "management" && section === "patient-flow-analytics") return <PatientFlowAnalytics/>;
  return <PlannedSection workspace={workspace} nav={nav} />;
}
