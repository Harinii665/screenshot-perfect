import { Link, useParams } from "@tanstack/react-router";

import { LogoMark } from "@/components/brand/Logo";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Workspace } from "@/lib/workspaces";

import { SectionLink } from "./SectionLink";

export function AppSidebar({ workspace }: { workspace: Workspace }) {
  const params = useParams({ strict: false });
  const active = params.section ?? "";
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="CareFlow home">
              <Link to="/">
                <LogoMark />
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm font-semibold">
                    Care<span className="text-primary">Flow</span>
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
                    <SectionLink
                      workspace={workspace.id}
                      section={nav.slug}
                      onClick={() => setOpenMobile(false)}
                    >
                      <nav.icon aria-hidden="true" />
                      <span>{nav.label}</span>
                    </SectionLink>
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
          Screens marked <span className="font-medium text-foreground">Planned</span> are labelled
          previews and are not implemented yet.
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
