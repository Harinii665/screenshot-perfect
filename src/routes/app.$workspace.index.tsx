import { createFileRoute } from "@tanstack/react-router";

import { AdminDashboard } from "@/components/dashboards/AdminDashboard";
import { ClinicalDashboard } from "@/components/dashboards/ClinicalDashboard";
import { ManagementDashboard } from "@/components/dashboards/ManagementDashboard";
import { OperationsDashboard } from "@/components/dashboards/OperationsDashboard";
import { PatientDashboard } from "@/components/dashboards/PatientDashboard";

export const Route = createFileRoute("/app/$workspace/")({
  component: WorkspaceDashboard,
});

function WorkspaceDashboard() {
  const { workspace } = Route.useParams();
  switch (workspace) {
    case "clinical":
      return <ClinicalDashboard />;
    case "operations":
      return <OperationsDashboard />;
    case "management":
      return <ManagementDashboard />;
    case "admin":
      return <AdminDashboard />;
    default:
      return <PatientDashboard />;
  }
}
