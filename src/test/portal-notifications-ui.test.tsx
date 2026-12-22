import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalPatientNotifications } from "@/components/sections/PortalPatientNotifications";
import type { PortalWorkspace } from "@/lib/portal-types";
import type { PatientReminderService } from "@/lib/portal-notifications";
vi.mock("@/lib/portal.functions", () => ({ getPortalPatientReminders: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#source">{children}</a>,
}));
const workspace = {
  role: "patient",
  organization: { id: "test-org", isFictional: true },
} as PortalWorkspace;
const response = {
  ok: true as const,
  feed: {
    items: [
      {
        key: "1",
        title: "Tomorrow: appointment",
        category: "visit" as const,
        detail: "Demo doctor",
        section: "appointments" as const,
      },
      {
        key: "2",
        title: "Published consultation summary",
        category: "care" as const,
        detail: "Summary available",
        section: "visit-history" as const,
      },
    ],
    total: 2,
    partial: false,
    summariesUnavailable: false,
  },
};
afterEach(cleanup);
it("loads, filters and refreshes the patient's reminders", async () => {
  const load = vi
    .fn<PatientReminderService>()
    .mockResolvedValueOnce(response)
    .mockResolvedValueOnce({ ok: true, feed: { ...response.feed, items: [], total: 0 } });
  render(<PortalPatientNotifications workspace={workspace} load={load} />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading reminders");
  expect(await screen.findByText("Tomorrow: appointment")).toBeInTheDocument();
  expect(load).toHaveBeenCalledWith("test-org");
  expect(screen.getAllByRole("link", { name: "Open related records" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Care updates" }));
  expect(screen.queryByText("Tomorrow: appointment")).not.toBeInTheDocument();
  expect(screen.getByText("Published consultation summary")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Refresh reminders" }));
  expect(
    await screen.findByText("No matching reminders in the loaded records."),
  ).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});
it("shows partial data warnings and a recoverable error on refresh", async () => {
  const load = vi
    .fn<PatientReminderService>()
    .mockResolvedValueOnce({
      ok: true,
      feed: { ...response.feed, partial: true, summariesUnavailable: true },
    })
    .mockRejectedValueOnce(new Error("failed"));
  render(<PortalPatientNotifications workspace={workspace} load={load} />);
  expect(await screen.findByText(/Only a limited set/)).toBeInTheDocument();
  expect(
    screen.getByText(/Published summary reminders are temporarily unavailable/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Refresh reminders" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load reminders.");
  expect(screen.queryByText("Demo doctor")).not.toBeInTheDocument();
});
it("does not request data for a non-patient or non-fictional workspace", () => {
  const load = vi.fn<PatientReminderService>();
  const { container, rerender } = render(
    <PortalPatientNotifications workspace={{ ...workspace, role: "doctor" }} load={load} />,
  );
  expect(container).toBeEmptyDOMElement();
  rerender(
    <PortalPatientNotifications
      workspace={{ ...workspace, organization: { ...workspace.organization, isFictional: false } }}
      load={load}
    />,
  );
  expect(container).toBeEmptyDOMElement();
  expect(load).not.toHaveBeenCalled();
});
