import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PortalVisitHistory } from "@/components/sections/PortalVisitHistory";
import { signedInWorkspace } from "@/lib/portal-navigation";
import type { PortalWorkspace } from "@/lib/portal-types";

afterEach(cleanup);
const patient = (id: string, name: string) => ({
  id,
  name,
  recordNumber: id,
  phone: null,
  email: null,
  registration: "Complete",
  hasAccount: true,
});
const a = (
  id: string,
  patientId: string,
  practitionerId: string,
  type: string,
  status = "completed",
) => ({
  id,
  patientId,
  practitionerId,
  type,
  status,
  startsAt: "2026-12-21T04:30:00Z",
  location: "Room 2",
  patientName: patientId,
  practitionerName: practitionerId,
});
const workspace = {
  organization: { id: "org", name: "Test", isFictional: true },
  role: "doctor",
  clinic: null,
  ownPractitionerIds: ["own"],
  patients: [patient("p1", "Arjun Test"), patient("p2", "Other Patient")],
  appointments: [
    a("a1", "p1", "own", "Assigned consultation"),
    a("a2", "p1", "other", "Other doctor visit"),
    a("a3", "p2", "other", "Unassigned consultation"),
    a("a4", "p1", "own", "Future appointment", "scheduled"),
  ],
} as PortalWorkspace;

it("shows assigned records and filters visits without exposing other doctors' appointments", () => {
  render(<PortalVisitHistory workspace={workspace} />);
  expect(screen.queryByText("Other Patient")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Arjun Test/ }));
  expect(screen.getByText("Assigned consultation")).toBeInTheDocument();
  expect(screen.queryByText("Other doctor visit")).not.toBeInTheDocument();
  expect(screen.queryByText("Future appointment")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Visit status"), { target: { value: "all" } });
  expect(screen.getByText("Future appointment")).toBeInTheDocument();
  expect(screen.queryByText("Unassigned consultation")).not.toBeInTheDocument();
});
it("only permits linked patient appointments in patient view", () => {
  render(
    <PortalVisitHistory
      workspace={{ ...workspace, role: "patient", patients: [workspace.patients[0]!] }}
    />,
  );
  expect(screen.getByText("Other doctor visit")).toBeInTheDocument();
  expect(screen.queryByText("Unassigned consultation")).not.toBeInTheDocument();
  expect(screen.queryByText("Other Patient")).not.toBeInTheDocument();
});
it("keeps the visit-history route restricted to patients", () => {
  expect(
    signedInWorkspace("patient", "Test", "Test").nav.some((n) => n.slug === "visit-history"),
  ).toBe(true);
  expect(
    signedInWorkspace("operations_staff", "Test", "Test").nav.some(
      (n) => n.slug === "visit-history",
    ),
  ).toBe(false);
  const { container } = render(
    <PortalVisitHistory workspace={{ ...workspace, role: "operations_staff" }} />,
  );
  expect(container).toBeEmptyDOMElement();
});
