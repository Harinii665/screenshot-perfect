import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalPreVisitOverview } from "@/components/sections/PortalPreVisitOverview";
import { preVisitFacts, validatePreVisitHighlights } from "@/lib/portal-previsit";
import type { PortalWorkspace } from "@/lib/portal-types";
import { signedInWorkspace } from "@/lib/portal-navigation";
afterEach(cleanup);
const visit = {
  id: "v1",
  patientId: "p1",
  practitionerId: "d1",
  patientName: "Arjun Test",
  practitionerName: "Dr Test",
  startsAt: "2026-12-21T04:00:00Z",
  type: "Assigned consultation",
  status: "completed",
  location: "Room 2",
};
const workspace = {
  organization: { id: "org", name: "Test", isFictional: true },
  role: "doctor",
  clinic: null,
  ownPractitionerIds: ["d1"],
  patients: [
    { id: "p1", name: "Arjun Test", recordNumber: "PT-TEST", registration: "Complete" },
    { id: "p2", name: "Other Test", recordNumber: "PT-OTHER", registration: "Complete" },
  ],
  appointments: [
    visit,
    { ...visit, id: "v2", patientId: "p2", practitionerId: "d2", type: "Other consultation" },
    { ...visit, id: "v3", practitionerId: "d2", type: "Other doctor visit" },
  ],
} as PortalWorkspace;
it("shows only assigned source facts without pretending to have clinical results", () => {
  render(<PortalPreVisitOverview workspace={workspace} />);
  expect(screen.queryByRole("button", { name: /Other Test/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  expect(screen.getByText(/Assigned consultation/)).toBeInTheDocument();
  expect(screen.queryByText(/Other doctor visit/)).not.toBeInTheDocument();
  expect(
    screen.getByText(
      /Clinical notes, allergies, medication history and diagnostic results are not connected/,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Generate highlights" })).not.toBeInTheDocument();
});
it("rejects fabricated and duplicate fact ids", () => {
  const facts = preVisitFacts(workspace, "p1");
  expect(validatePreVisitHighlights(facts, ["visit:v1"])).toEqual([facts[1]]);
  expect(validatePreVisitHighlights(facts, ["visit:v2"])).toBeNull();
  expect(validatePreVisitHighlights(facts, ["registration", "registration"])).toBeNull();
  expect(preVisitFacts(workspace, "p2")).toEqual([]);
});
it("uses only source facts when a future AI adapter is present", async () => {
  const select = vi.fn(async () => ({ ok: true as const, factIds: ["invented"] }));
  render(<PortalPreVisitOverview workspace={workspace} service={{ select }} />);
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  fireEvent.click(screen.getByRole("button", { name: "Generate highlights" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Highlights could not be verified");
  expect(select).toHaveBeenCalledWith({ organizationId: "org", patientId: "p1" });
});
it("restricts pre-visit overview navigation to doctors", () => {
  expect(
    signedInWorkspace("doctor", "Test", "Test").nav.some((n) => n.slug === "pre-visit-overview"),
  ).toBe(true);
  expect(
    signedInWorkspace("patient", "Test", "Test").nav.some((n) => n.slug === "pre-visit-overview"),
  ).toBe(false);
  const { container } = render(
    <PortalPreVisitOverview workspace={{ ...workspace, role: "operations_staff" }} />,
  );
  expect(container).toBeEmptyDOMElement();
});
