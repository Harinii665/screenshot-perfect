import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";

import { AppHeader, DemoBanner } from "@/components/layout/AppHeader";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { DemoStoreProvider } from "@/lib/demo-store";
import { getWorkspace } from "@/lib/workspaces";

export const Route = createFileRoute("/app/$workspace")({
  beforeLoad: ({ params }) => {
    if (!getWorkspace(params.workspace)) throw notFound();
  },
  head: () => ({
    meta: [{ title: "CareFlow demo workspaces" }, { name: "robots", content: "noindex" }],
  }),
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  const { workspace: id } = Route.useParams();
  const workspace = getWorkspace(id);
  if (!workspace) return null;
  return (
    <DemoStoreProvider>
      <SidebarProvider>
        <AppSidebar workspace={workspace} />
        <SidebarInset className="min-w-0 bg-background">
          <DemoBanner />
          <AppHeader workspace={workspace} />
          <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </DemoStoreProvider>
  );
}
