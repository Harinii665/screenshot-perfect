import { ArrowLeft, Hammer } from "lucide-react";

import { SectionLink } from "@/components/layout/SectionLink";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { getModule, type NavItem, type Workspace } from "@/lib/workspaces";

/** Clearly labelled placeholder for sections that are not implemented yet. */
export function PlannedSection({ workspace, nav }: { workspace: Workspace; nav: NavItem }) {
  const module = getModule(nav.module);
  return (
    <>
      <PageHeader title={nav.label} description={nav.summary} />
      <div className="rounded-lg border border-dashed bg-card p-6 sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/25 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
          <Hammer className="size-3.5" aria-hidden="true" />
          Planned — not yet implemented
        </span>
        <h2 className="mt-4 text-lg font-semibold">This screen is part of a later development stage</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {nav.label} is reserved in the {workspace.name} navigation so the overall structure can be
          reviewed. No data is shown here and nothing can be saved yet.
        </p>
        {module && (
          <div className="mt-6 max-w-2xl rounded-lg border bg-background p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Belongs to module {module.id}
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold">
              <module.icon className="size-4 text-primary" aria-hidden="true" />
              {module.name}
            </p>
            <ul className="mt-3 grid gap-1.5 text-sm text-muted-foreground sm:grid-cols-2">
              {module.features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-secondary" aria-hidden="true" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Button asChild variant="outline" size="sm" className="mt-6">
          <SectionLink workspace={workspace.id}>
            <ArrowLeft aria-hidden="true" />
            Back to dashboard
          </SectionLink>
        </Button>
      </div>
    </>
  );
}
