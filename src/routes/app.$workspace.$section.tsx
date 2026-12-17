import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";

import { ReceptionSettingsScreen, ReceptionCallScreen, ReceptionAnalyticsScreen } from "@/components/sections/Receptionist";
import { AppointmentWorkspace } from "@/components/sections/AppointmentBooking";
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
  return <PlannedSection workspace={workspace} nav={nav} />;
}
