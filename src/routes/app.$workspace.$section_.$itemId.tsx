import { createFileRoute, notFound } from "@tanstack/react-router";

import { AiDraftPanel } from "@/components/shared/AiDraftPanel";
import { ActivityTimeline } from "@/components/shared/ActivityTimeline";
import { VerifiedLabel } from "@/components/shared/Labels";
import { PatientCard } from "@/components/shared/PatientCard";
import { SectionCard } from "@/components/shared/SectionCard";
import { aiDrafts, getPatient, patientTimeline } from "@/data/mock";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/app/$workspace/$section_/$itemId")({
  beforeLoad: ({ params }) => {
    if (params.workspace !== "clinical" || params.section !== "patients" || !getPatient(params.itemId)) {
      throw notFound();
    }
  },
  component: PatientWorkspace,
});

function PatientWorkspace() {
  const { itemId } = Route.useParams();
  const patient = getPatient(itemId);
  if (!patient) return null;
  const drafts = aiDrafts.filter((d) => d.patientId === patient.id);
  const history = patientTimeline.filter((t) => t.patientId === patient.id);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <PatientCard patient={patient} />
        <SectionCard title="History" action={<VerifiedLabel />}>
          <ActivityTimeline
            items={history.map((h) => ({
              id: `${h.date}-${h.title}`,
              title: h.title,
              detail: h.detail,
              time: formatDate(h.date),
            }))}
          />
        </SectionCard>
      </div>
      <SectionCard title="AI summaries" description="Drafts need clinician review." contentClassName="space-y-3">
        {drafts.map((d) => (
          <AiDraftPanel key={d.id} draft={d} showPatient={false} />
        ))}
        {drafts.length === 0 && <p className="text-sm text-muted-foreground">No drafts for this patient.</p>}
      </SectionCard>
    </div>
  );
}
