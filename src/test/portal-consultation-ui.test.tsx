import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalConsultations } from "@/components/sections/PortalConsultations";
import { changePortalConsultation } from "@/lib/portal.functions";
import { calendarDayPlus, clinicDate, clinicInstant } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";
vi.mock("@/lib/portal.functions", () => ({ changePortalConsultation: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const tz = "Asia/Kolkata";
function workspace(): PortalWorkspace {
  const today = clinicDate(new Date(), tz);
  const timestamp = (date: string) => clinicInstant(date, "10:00", tz)!.toISOString();
  return {
    organization: { id: "org", name: "Hospital A", isFictional: true },
    role: "doctor",
    ownPractitionerIds: ["me"],
    clinic: {
      name: "Clinic A",
      timezone: tz,
      opensAt: "09:00",
      closesAt: "17:00",
      workingDays: [1, 2, 3, 4, 5],
      languages: ["English"],
    },
    patients: [
      {
        id: "p1",
        name: "Arjun Test",
        recordNumber: "PT-01",
        registration: "Complete",
        phone: null,
        email: null,
        hasAccount: false,
      },
      {
        id: "p2",
        name: "Priya Test",
        recordNumber: "PT-02",
        registration: "Pending",
        phone: null,
        email: null,
        hasAccount: false,
      },
    ],
    appointments: [
      {
        id: "a1",
        patientId: "p1",
        patientName: "Arjun Test",
        patientRecordNumber: "PT-01",
        type: "Consultation",
        status: "waiting",
        startsAt: timestamp(today),
        location: "Room 1",
        practitionerId: "me",
        practitionerName: "Dr. Me",
        queueToken: "Q-001",
      },
      {
        id: "a2",
        patientId: "p2",
        patientName: "Priya Test",
        patientRecordNumber: "PT-02",
        type: "Consultation",
        status: "checked_in",
        startsAt: timestamp(today),
        location: "Room 1",
        practitionerId: "me",
        practitionerName: "Dr. Me",
        queueToken: "Q-002",
      },
      {
        id: "a3",
        patientId: "p1",
        patientName: "Earlier Active",
        patientRecordNumber: "PT-01",
        type: "Consultation",
        status: "in_consultation",
        startsAt: timestamp(calendarDayPlus(today, -2)),
        location: "Room 1",
        practitionerId: "me",
        practitionerName: "Dr. Me",
        queueToken: "Q-003",
      },
      {
        id: "a4",
        patientId: "p1",
        patientName: "Other Doctor's Patient",
        patientRecordNumber: "PT-01",
        type: "Consultation",
        status: "waiting",
        startsAt: timestamp(today),
        location: "Room 2",
        practitionerId: "other",
        practitionerName: "Dr. Other",
        queueToken: "Q-004",
      },
      {
        id: "a5",
        patientId: "p1",
        patientName: "Future Patient",
        patientRecordNumber: "PT-01",
        type: "Consultation",
        status: "waiting",
        startsAt: timestamp(calendarDayPlus(today, 1)),
        location: "Room 1",
        practitionerId: "me",
        practitionerName: "Dr. Me",
        queueToken: "Q-005",
      },
      {
        id: "a6",
        patientId: "p1",
        patientName: "Completed Patient",
        patientRecordNumber: "PT-01",
        type: "Consultation",
        status: "completed",
        startsAt: timestamp(today),
        location: "Room 1",
        practitionerId: "me",
        practitionerName: "Dr. Me",
        queueToken: "Q-006",
      },
    ],
    practitioners: [],
    calls: [],
    callbacks: [],
    analytics: null,
    members: [],
    invitations: [],
    audit: [],
  };
}
function row(name: string) {
  return within(screen.getByText(name).closest("li")!);
}
it("shows the doctor's own active visits with search and token, not other doctors or completed visits by default", () => {
  render(<PortalConsultations workspace={workspace()} refresh={vi.fn()} />);
  expect(screen.getByText("Q-001")).toBeInTheDocument();
  expect(screen.queryByText("Other Doctor's Patient")).not.toBeInTheDocument();
  expect(screen.queryByText("Completed Patient")).not.toBeInTheDocument();
  expect(row("Arjun Test").getByRole("button", { name: "Start consultation" })).toBeEnabled();
  expect(row("Priya Test").getByRole("button", { name: "Start consultation" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Search consultations"), { target: { value: "Q-001" } });
  expect(screen.getByText("Arjun Test")).toBeInTheDocument();
  expect(screen.queryByText("Priya Test")).not.toBeInTheDocument();
});
it("starts the consultation only after confirmation and refreshes on success", async () => {
  const refresh = vi.fn();
  vi.mocked(changePortalConsultation).mockResolvedValueOnce({ ok: true });
  render(<PortalConsultations workspace={workspace()} refresh={refresh} />);
  fireEvent.click(row("Arjun Test").getByRole("button", { name: "Start consultation" }));
  expect(changePortalConsultation).not.toHaveBeenCalled();
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Start consultation",
    }),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(changePortalConsultation).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", appointmentId: "a1", status: "in_consultation" },
  });
});
it("shows older ongoing consultations for review while preventing future starts", async () => {
  const refresh = vi.fn();
  vi.mocked(changePortalConsultation).mockResolvedValueOnce({ ok: true });
  render(<PortalConsultations workspace={workspace()} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "All dates" }));
  expect(row("Future Patient").getByRole("button", { name: "Start consultation" })).toBeDisabled();
  fireEvent.click(row("Earlier Active").getByRole("button", { name: "Complete consultation" }));
  const dialog = within(await screen.findByRole("alertdialog"));
  expect(dialog.getByText(/earlier date/)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Complete consultation" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(changePortalConsultation).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", appointmentId: "a3", status: "completed" },
  });
});
it("shows completed history as read-only", () => {
  render(<PortalConsultations workspace={workspace()} refresh={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Consultation status"), {
    target: { value: "completed" },
  });
  expect(screen.getByText("Completed Patient")).toBeInTheDocument();
  expect(
    row("Completed Patient").queryByRole("button", { name: /consultation/i }),
  ).not.toBeInTheDocument();
});
it("does not show visit actions without a linked practitioner", () => {
  const w = workspace();
  w.ownPractitionerIds = [];
  render(<PortalConsultations workspace={w} refresh={vi.fn()} />);
  expect(screen.getByRole("alert")).toHaveTextContent("No active practitioner");
  expect(screen.queryByRole("button", { name: "Start consultation" })).not.toBeInTheDocument();
});
it("reports a refused transition without refreshing or claiming completion", async () => {
  const refresh = vi.fn();
  vi.mocked(changePortalConsultation).mockResolvedValueOnce({
    ok: false,
    error: "Visit already changed",
  });
  render(<PortalConsultations workspace={workspace()} refresh={refresh} />);
  fireEvent.click(row("Arjun Test").getByRole("button", { name: "Start consultation" }));
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Start consultation",
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("Visit already changed");
  expect(refresh).not.toHaveBeenCalled();
});
