import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { getPortalPublishedVisitSummaries } from "@/lib/portal.functions";
import type { ActionResult, PortalWorkspace } from "@/lib/portal-types";
import type { PublishedVisitSummary } from "@/lib/portal-documentation";
import { PortalPublishedVisitSummaries } from "./PortalClinicalDocumentation";

type LoadSummaries = (
  organizationId: string,
) => Promise<ActionResult<{ summaries: PublishedVisitSummary[] }>>;
const loadPublished: LoadSummaries = (organizationId) =>
  getPortalPublishedVisitSummaries({ data: { organizationId } });

export function PortalPatientSummaries({
  workspace,
  load = loadPublished,
}: {
  workspace: PortalWorkspace;
  load?: LoadSummaries;
}) {
  if (workspace.role !== "patient" || !workspace.organization.isFictional) return null;
  return <SummaryLoader key={workspace.organization.id} workspace={workspace} load={load} />;
}

function SummaryLoader({ workspace, load }: { workspace: PortalWorkspace; load: LoadSummaries }) {
  const [result, setResult] = useState<ActionResult<{ summaries: PublishedVisitSummary[] }> | null>(
    null,
  );
  const [revision, setRevision] = useState(0);
  const org = workspace.organization.id;
  useEffect(() => {
    let current = true;
    setResult(null);
    load(org)
      .then((response) => {
        if (current) setResult(response);
      })
      .catch(() => {
        if (current) setResult({ ok: false, error: "Could not load summaries." });
      });
    return () => {
      current = false;
    };
  }, [org, load, revision]);

  if (result?.ok)
    return <PortalPublishedVisitSummaries workspace={workspace} summaries={result.summaries} />;
  return (
    <SectionCard title="Published consultation summaries">
      {result === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading published summaries…
        </p>
      ) : (
        <>
          <p role="alert" className="text-sm text-destructive">
            Unable to load your published consultation summaries. Please retry.
          </p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => {
              setResult(null);
              setRevision((r) => r + 1);
            }}
          >
            Retry
          </Button>
        </>
      )}
    </SectionCard>
  );
}
