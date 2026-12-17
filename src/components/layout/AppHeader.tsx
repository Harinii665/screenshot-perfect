import { Link, useParams } from "@tanstack/react-router";
import { Bell, Check, ChevronsUpDown, FlaskConical } from "lucide-react";
import { Fragment } from "react";

import { NotificationPanel } from "@/components/shared/NotificationPanel";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { notifications, patientName } from "@/data/mock";
import { initials } from "@/lib/format";
import { getNavItem, WORKSPACES, type Workspace } from "@/lib/workspaces";

import { SectionLink } from "./SectionLink";

export function DemoBanner() {
  return (
    <div className="flex items-center justify-center gap-2 border-b border-warning/25 bg-warning/10 px-4 py-1.5 text-center text-xs text-warning">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
      <p>
        <span className="font-semibold">Demo Mode</span> — fictional data only. Switching workspaces
        is for exploring the interface; it is not sign-in or access control.
      </p>
    </div>
  );
}

export function AppHeader({ workspace }: { workspace: Workspace }) {
  const params = useParams({ strict: false });
  const section = params.section ?? "";
  const nav = getNavItem(workspace, section);
  const crumbs: { label: string; section?: string }[] = [];
  if (section) crumbs.push({ label: nav?.label ?? "Not found", section });
  if (params.itemId) crumbs.push({ label: patientName(params.itemId) });

  const items = notifications.filter((n) => n.workspace === workspace.id);
  const unread = items.filter((n) => n.unread).length;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-4">
      <SidebarTrigger aria-label="Toggle navigation" />
      <Separator orientation="vertical" className="mr-1 h-5" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="hidden md:inline-flex">
            {crumbs.length === 0 ? (
              <BreadcrumbPage>{workspace.name}</BreadcrumbPage>
            ) : (
              <BreadcrumbLink asChild>
                <SectionLink workspace={workspace.id}>{workspace.name}</SectionLink>
              </BreadcrumbLink>
            )}
          </BreadcrumbItem>
          {crumbs.length === 0 && (
            <BreadcrumbItem className="md:hidden">
              <BreadcrumbPage>Dashboard</BreadcrumbPage>
            </BreadcrumbItem>
          )}
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.label}>
              <BreadcrumbSeparator className={index === 0 ? "hidden md:block" : undefined} />
              <BreadcrumbItem className="min-w-0">
                {index === crumbs.length - 1 || !crumb.section ? (
                  <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <SectionLink workspace={workspace.id} section={crumb.section}>
                      {crumb.label}
                    </SectionLink>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="shrink-0 gap-2">
            <workspace.icon aria-hidden="true" />
            <span className="hidden lg:inline">Demo workspace</span>
            <ChevronsUpDown className="text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Switch demo workspace</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <DropdownMenuLabel className="font-normal">
            <p className="text-sm font-medium">Switch demo workspace</p>
            <p className="text-xs text-muted-foreground">
              For interface exploration only — not real sign-in or permissions.
            </p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {WORKSPACES.map((ws) => (
            <DropdownMenuItem key={ws.id} asChild>
              <Link to="/app/$workspace" params={{ workspace: ws.id }} className="cursor-pointer gap-3">
                <ws.icon className="text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{ws.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {ws.persona.name} · fictional
                  </span>
                </span>
                {ws.id === workspace.id && <Check className="text-primary" aria-hidden="true" />}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/" className="cursor-pointer">
              Exit demo
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={`Notifications, ${unread} unread`}>
            <Bell aria-hidden="true" />
            {unread > 0 && (
              <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-destructive ring-2 ring-card" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-88 max-w-[calc(100vw-2rem)] p-0">
          <div className="border-b px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-xs text-muted-foreground">{unread} unread · sample notifications</p>
          </div>
          <div className="max-h-80 overflow-y-auto px-4">
            <NotificationPanel items={items} compact />
          </div>
        </PopoverContent>
      </Popover>

      <div className="hidden items-center gap-2 pl-1 sm:flex">
        <Avatar className="size-8">
          <AvatarFallback className="bg-primary text-xs font-medium text-primary-foreground">
            {initials(workspace.persona.name)}
          </AvatarFallback>
        </Avatar>
        <div className="hidden leading-tight xl:block">
          <p className="text-sm font-medium text-foreground">{workspace.persona.name}</p>
          <p className="text-xs text-muted-foreground">{workspace.persona.role}</p>
        </div>
      </div>
    </header>
  );
}
