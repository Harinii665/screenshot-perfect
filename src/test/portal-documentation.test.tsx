import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  PortalClinicalDocumentation,
  PortalPublishedVisitSummaries,
} from "@/components/sections/PortalClinicalDocumentation";
import type { ClinicalDocumentationService, ClinicalNote } from "@/lib/portal-documentation";
import { PortalPatientSummaries } from "@/components/sections/PortalPatientSummaries";
import { signedInWorkspace } from "@/lib/portal-navigation";
import type { PortalWorkspace } from "@/lib/portal-types";

afterEach(cleanup);
const visit = {
  id: "visit",
  patientId: "patient",
  practitionerId: "doctor",
  patientName: "Arjun Test",
  patientRecordNumber: "PT-TEST",
  practitionerName: "Dr Test",
  startsAt: "2026-12-21T04:00:00Z",
  status: "completed",
  type: "Consultation",
  location: "Room 2",
};
const w = {
  role: "doctor",
  organization: { id: "org", name: "Test", isFictional: true },
  clinic: null,
  ownPractitionerIds: ["doctor"],
  patients: [{ id: "patient", name: "Arjun Test", recordNumber: "PT-TEST" }],
  appointments: [
    visit,
    { ...visit, id: "other", practitionerId: "other", patientName: "Other patient" },
  ],
} as PortalWorkspace;
const saved: ClinicalNote = {
  appointmentId: "visit",
  clinicianNote: "Private fictional note",
  patientSummary: "Fictional visit reviewed",
  followUp: "Fictional follow-up",
  updatedAt: "2026-12-21T05:00:00Z",
  publishedAt: null,
};
function service(): ClinicalDocumentationService {
  return {
    load: vi.fn(async () => ({ ok: true as const, note: null })),
    saveDraft: vi.fn(async () => ({ ok: true as const, note: saved })),
    publish: vi.fn(async () => ({
      ok: true as const,
      note: { ...saved, publishedAt: "2026-12-21T05:30:00Z" },
    })),
  };
}
it("saves a private draft and publishes only after reviewing a saved completed-visit summary", async () => {
  const api = service();
  render(<PortalClinicalDocumentation workspace={w} service={api} />);
  expect(screen.queryByRole("button", { name: /Other patient/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  const notes = await screen.findByLabelText(/Private clinician notes/);
  fireEvent.change(notes, { target: { value: saved.clinicianNote } });
  fireEvent.change(screen.getByLabelText(/Patient-facing consultation summary/), {
    target: { value: saved.patientSummary },
  });
  fireEvent.change(screen.getByLabelText(/Clinician-authored follow-up/), {
    target: { value: saved.followUp },
  });
  expect(screen.getByRole("button", { name: "Review for publication" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await screen.findByText("Draft saved.");
  expect(api.saveDraft).toHaveBeenCalledWith({
    organizationId: "org",
    appointmentId: "visit",
    draft: {
      clinicianNote: saved.clinicianNote,
      patientSummary: saved.patientSummary,
      followUp: saved.followUp,
    },
    expectedUpdatedAt: null,
  });
  expect(api.publish).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Review for publication" }));
  expect(screen.getByText("Patient-visible preview")).toBeInTheDocument();
  expect(api.publish).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm publication" }));
  await screen.findByText("Patient summary published.");
  expect(api.publish).toHaveBeenCalledWith({
    organizationId: "org",
    appointmentId: "visit",
    expectedUpdatedAt: saved.updatedAt,
  });
  expect(notes).toBeDisabled();
});
it("blocks publication during an active consultation", async () => {
  const api = service();
  vi.mocked(api.load).mockResolvedValue({ ok: true, note: saved });
  render(
    <PortalClinicalDocumentation
      workspace={{ ...w, appointments: [{ ...visit, status: "in_consultation" }] }}
      service={api}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  await screen.findByLabelText(/Private clinician notes/);
  expect(screen.getByRole("button", { name: "Review for publication" })).toBeDisabled();
  expect(api.publish).not.toHaveBeenCalled();
});
it("never shows another patient's summary or private draft fields", () => {
  const { container } = render(
    <PortalPublishedVisitSummaries
      workspace={{ ...w, role: "patient" }}
      summaries={[
        {
          ...saved,
          patientId: "patient",
          summary: saved.patientSummary,
          publishedAt: "2026-12-21T05:30:00Z",
        },
        {
          appointmentId: "other",
          patientId: "different",
          summary: "Unrelated summary",
          followUp: "",
          publishedAt: "2026-12-21T05:30:00Z",
        },
      ]}
    />,
  );
  expect(screen.getByText(saved.patientSummary)).toBeInTheDocument();
  expect(container).not.toHaveTextContent(saved.clinicianNote);
  expect(container).not.toHaveTextContent("Unrelated summary");
});
it("does not load documentation for non-doctors", () => {
  const api = service();
  const { container } = render(
    <PortalClinicalDocumentation workspace={{ ...w, role: "operations_staff" }} service={api} />,
  );
  expect(container).toBeEmptyDOMElement();
  expect(api.load).not.toHaveBeenCalled();
});
it("fails closed on an unconfirmed save", async () => {
  const api = service();
  vi.mocked(api.saveDraft).mockRejectedValue(new Error("timeout"));
  render(<PortalClinicalDocumentation workspace={w} service={api} />);
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  fireEvent.change(await screen.findByLabelText(/Private clinician notes/), {
    target: { value: saved.clinicianNote },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Reload before retrying"),
  );
  expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  expect(api.publish).not.toHaveBeenCalled();
});

it("does not show the private documentation route outside the doctor role", () => {
  for (const role of ["patient", "operations_staff", "administrator", "management"] as const) {
    expect(
      signedInWorkspace(role, "Test", "Test").nav.some((n) => n.slug === "documentation"),
    ).toBe(false);
  }
  expect(
    signedInWorkspace("doctor", "Test", "Test").nav.some((n) => n.slug === "documentation"),
  ).toBe(true);
});
it("loads published summaries only for patients and correctly handles a retry", async () => {
  const record = {
    appointmentId: "visit",
    patientId: "patient",
    summary: saved.patientSummary,
    followUp: saved.followUp,
    publishedAt: "2026-12-21T05:30:00Z",
  };
  const load = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, error: "unavailable" })
    .mockResolvedValueOnce({ ok: true, summaries: [record] });
  const { rerender } = render(<PortalPatientSummaries workspace={w} load={load} />);
  expect(load).not.toHaveBeenCalled();
  rerender(<PortalPatientSummaries workspace={{ ...w, role: "patient" }} load={load} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load");
  expect(screen.queryByText(saved.patientSummary)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText(saved.patientSummary)).toBeInTheDocument();
  expect(screen.getByText(saved.followUp)).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

it("requires fictional consent and clinician review before applying an AI suggestion, without saving or publishing", async () => {
  const api = service();
  const assistant = vi.fn(async () => ({
    ok: true as const,
    suggestion: "Reported history:\n- Fictional observation\n- Fictional note",
  }));
  render(<PortalClinicalDocumentation workspace={w} service={api} assistant={assistant} />);
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  const notes = await screen.findByLabelText(/Private clinician notes/);
  fireEvent.change(notes, { target: { value: "Fictional observation\nFictional note" } });
  expect(screen.getByRole("button", { name: "Suggest note structure" })).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I confirm these are fictional/));
  fireEvent.click(screen.getByRole("button", { name: "Suggest note structure" }));
  await screen.findByText("Review AI-assisted draft");
  expect(notes).toHaveValue("Fictional observation\nFictional note");
  expect(api.saveDraft).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Use suggested structure" }));
  expect(notes).toHaveValue("Reported history:\n- Fictional observation\n- Fictional note");
  expect(api.saveDraft).not.toHaveBeenCalled();
  expect(api.publish).not.toHaveBeenCalled();
});
