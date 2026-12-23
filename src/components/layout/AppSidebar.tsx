import { Link, useParams } from "@tanstack/react-router";

import { LogoMark } from "@/components/brand/Logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Workspace } from "@/lib/workspaces";

import { SectionLink } from "./SectionLink";

export function AppSidebar({
  workspace,
  portal,
}: {
  workspace: Workspace;
  portal?: { section: string };
}) {
  const params = useParams({ strict: false });
  const active = portal ? portal.section : (params.section ?? "");
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="Sevanya home">
              <Link to={portal ? "/portal" : "/"}>
                <LogoMark />
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm font-semibold">
                    Seva<span className="text-primary">nya</span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{workspace.name}</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {workspace.nav.map((nav) => (
                <SidebarMenuItem key={nav.slug || "dashboard"}>
                  <SidebarMenuButton asChild isActive={active === nav.slug} tooltip={nav.label}>
                    {portal ? (
                      <Link
                        to="/portal"
                        search={nav.slug ? { section: nav.slug } : {}}
                        onClick={() => setOpenMobile(false)}
                      >
                        <nav.icon aria-hidden="true" />
                        <span>{nav.label}</span>
                      </Link>
                    ) : (
                      <SectionLink
                        workspace={workspace.id}
                        section={nav.slug}
                        onClick={() => setOpenMobile(false)}
                      >
                        <nav.icon aria-hidden="true" />
                        <span>{nav.label}</span>
                      </SectionLink>
                    )}
                  </SidebarMenuButton>
                  {!nav.ready && (
                    <SidebarMenuBadge className="text-[10px] font-normal text-muted-foreground">
                      Planned
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t group-data-[collapsible=icon]:hidden">
        <p className="px-2 py-1 text-xs leading-relaxed text-muted-foreground">
          {portal ? (
            workspace.nav.some((item) =>
              ["medical-documents", "document-review"].includes(item.slug),
            ) ? (
              "Database-connected sections and local OCR tools. Fictional records only."
            ) : (
              "Only database-connected sections are shown. Fictional records only."
            )
          ) : (
            <>
              Screens marked <span className="font-medium text-foreground">Planned</span> are
              labelled previews and are not implemented yet.
            </>
          )}
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
