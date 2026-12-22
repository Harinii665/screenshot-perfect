import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalPatientAssistant } from "@/components/sections/PortalPatientAssistant";
import type { PortalWorkspace } from "@/lib/portal-types";
import type { PatientAssistantService } from "@/lib/portal-patient-assistant";
vi.mock("@/lib/portal.functions", () => ({ askPortalPatientAssistant: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#source">{children}</a>,
}));
const workspace = {
  role: "patient",
  organization: { id: "test-org", isFictional: true, name: "Test" },
} as PortalWorkspace;
const response = {
  ok: true as const,
  answer: {
    message: "Your next visit",
    records: [{ title: "Consultation", details: ["Dr. Elena Marsh"] }],
    section: "appointments" as const,
  },
};
afterEach(cleanup);
it("shows saved answers on button click, no AI consent required", async () => {
  const service = vi.fn<PatientAssistantService>().mockResolvedValue(response);
  render(<PortalPatientAssistant workspace={workspace} service={service} />);
  fireEvent.click(screen.getByRole("button", { name: "When is my next appointment?" }));
  expect(await screen.findByText("Dr. Elena Marsh")).toBeInTheDocument();
  expect(service).toHaveBeenCalledWith({
    organizationId: "test-org",
    kind: "topic",
    topic: "next_appointment",
  });
  expect(screen.getByRole("link", { name: "Open source records" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(screen.queryByText("Dr. Elena Marsh")).not.toBeInTheDocument();
});
it("does not enable free-text AI without explicit consent and clears the typed question", async () => {
  const service = vi.fn<PatientAssistantService>().mockResolvedValue(response);
  render(<PortalPatientAssistant workspace={workspace} service={service} />);
  const input = screen.getByLabelText("Ask a question");
  fireEvent.change(input, { target: { value: "When is my next visit?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  await waitFor(() => expect(input).toHaveValue(""));
  expect(service).toHaveBeenCalledWith({
    organizationId: "test-org",
    kind: "question",
    question: "When is my next visit?",
    allowAI: false,
  });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(input, { target: { value: "Could you help me find my next visit?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  await waitFor(() => expect(service).toHaveBeenCalledTimes(2));
  expect(service).toHaveBeenLastCalledWith(expect.objectContaining({ allowAI: true }));
});
it("ignores an in-flight answer after clearing and does not show errors as records", async () => {
  let complete!: (result: Awaited<ReturnType<PatientAssistantService>>) => void;
  const service = vi
    .fn<PatientAssistantService>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce({ ok: false, error: "Unavailable" });
  render(<PortalPatientAssistant workspace={workspace} service={service} />);
  const next = screen.getByRole("button", { name: "When is my next appointment?" });
  fireEvent.click(next);
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  complete(response);
  fireEvent.click(next);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unavailable");
  expect(screen.queryByText("Dr. Elena Marsh")).not.toBeInTheDocument();
});
it("does not render for non-patient roles or real organisations", () => {
  const { container, rerender } = render(
    <PortalPatientAssistant workspace={{ ...workspace, role: "doctor" }} />,
  );
  expect(container).toBeEmptyDOMElement();
  rerender(
    <PortalPatientAssistant
      workspace={{ ...workspace, organization: { ...workspace.organization, isFictional: false } }}
    />,
  );
  expect(container).toBeEmptyDOMElement();
});
