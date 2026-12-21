import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalVisitFlow } from "@/components/sections/PortalVisitFlow";
import { PortalRegistrationReview } from "@/components/shared/PortalRegistrationReview";
import {
  checkInPortalAppointment,
  markPortalAppointmentWaiting,
  verifyPortalPatient,
  updatePortalPatientPhone,
} from "@/lib/portal.functions";
import { clinicDate, clinicInstant, calendarDayPlus } from "@/lib/portal-appointments";
import type { PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  checkInPortalAppointment: vi.fn(),
  markPortalAppointmentWaiting: vi.fn(),
  verifyPortalPatient: vi.fn(),
  updatePortalPatientPhone: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const zone = "Asia/Kolkata";
function workspace(): PortalWorkspace {
  const today = clinicDate(new Date(), zone);
  const starts = (date: string) => clinicInstant(date, "10:00", zone)!.toISOString();
  return {
    organization: { id: "org", name: "Hospital A", isFictional: true },
    role: "operations_staff",
    clinic: {
      name: "Clinic A",
      timezone: zone,
      opensAt: "09:00",
      closesAt: "17:00",
      workingDays: [1, 2, 3, 4, 5],
      languages: ["English"],
    },
    patients: [
      {
        id: "p1",
        name: "Arjun Test",
        recordNumber: "PT-001",
        birthDate: "2000-08-12",
        registration: "Complete",
        hasAccount: false,
        phone: null,
        email: null,
      },
      {
        id: "p2",
        name: "Priya Test",
        recordNumber: "PT-002",
        birthDate: "2000-04-12",
        registration: "Pending",
        hasAccount: false,
        phone: null,
        email: "priya@example.test",
      },
    ],
    practitioners: [],
    appointments: [
      {
        id: "a1",
        startsAt: starts(today),
        type: "Consultation",
        status: "confirmed",
        location: "Room 1",
        patientName: "Arjun Test",
        patientId: "p1",
        patientRecordNumber: "PT-001",
        practitionerName: "Dr. Example",
      },
      {
        id: "a2",
        startsAt: starts(today),
        type: "Consultation",
        status: "scheduled",
        location: "Room 1",
        patientName: "Priya Test",
        patientId: "p2",
        patientRecordNumber: "PT-002",
        practitionerName: "Dr. Example",
      },
      {
        id: "a3",
        startsAt: starts(calendarDayPlus(today, 1)),
        type: "Consultation",
        status: "confirmed",
        location: "Room 1",
        patientName: "Arjun Future",
        patientId: "p1",
        patientRecordNumber: "PT-001",
        practitionerName: "Dr. Example",
      },
    ],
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
it("defaults to today's visits and permits future previews without early check-in", () => {
  render(<PortalVisitFlow workspace={workspace()} refresh={vi.fn()} mode="check-in" />);
  expect(screen.queryByText("Arjun Future")).not.toBeInTheDocument();
  expect(row("Arjun Test").getByRole("button", { name: "Check in and issue token" })).toBeEnabled();
  expect(
    row("Priya Test").getByRole("button", { name: "Check in and issue token" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "All dates" }));
  expect(
    row("Arjun Future").getByRole("button", { name: "Check in and issue token" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Search visits"), { target: { value: "PT-002" } });
  expect(screen.getByText("Priya Test")).toBeInTheDocument();
  expect(screen.queryByText("Arjun Test")).not.toBeInTheDocument();
  expect(checkInPortalAppointment).not.toHaveBeenCalled();
});
it("reviews a pending registration and calls the server only after explicit acknowledgement", async () => {
  const w = workspace(),
    refresh = vi.fn();
  vi.mocked(verifyPortalPatient).mockResolvedValueOnce({ ok: true });
  render(<PortalVisitFlow workspace={w} refresh={refresh} mode="check-in" />);
  fireEvent.click(row("Priya Test").getByRole("button", { name: "Review registration" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("button", { name: "Verify registration" })).toBeDisabled();
  fireEvent.click(dialog.getByRole("checkbox"));
  fireEvent.click(dialog.getByRole("button", { name: "Verify registration" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(verifyPortalPatient).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", patientId: "p2" },
  });
});
it("adds missing contact to the existing record, then verifies only after acknowledgement", async () => {
  const w = workspace(),
    refresh = vi.fn(),
    onClose = vi.fn();
  w.patients[1]!.email = null;
  vi.mocked(updatePortalPatientPhone).mockResolvedValueOnce({ ok: true, phone: "+12025550101" });
  vi.mocked(verifyPortalPatient).mockResolvedValueOnce({ ok: true });
  render(
    <PortalRegistrationReview
      workspace={w}
      patient={w.patients[1]!}
      onClose={onClose}
      refresh={refresh}
    />,
  );
  expect(screen.getByText(/No contact details are saved/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Verify registration" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Save phone number" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "+1 202 555 0101" } });
  fireEvent.click(screen.getByRole("button", { name: "Save phone number" }));
  expect(await screen.findByText("+12025550101")).toBeInTheDocument();
  expect(updatePortalPatientPhone).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", patientId: "p2", phone: "+12025550101" },
  });
  expect(verifyPortalPatient).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Verify registration" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(verifyPortalPatient).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", patientId: "p2" },
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});
it("keeps a missing-contact record unverified when saving a phone fails", async () => {
  const w = workspace(),
    refresh = vi.fn();
  w.patients[1]!.email = null;
  vi.mocked(updatePortalPatientPhone).mockResolvedValueOnce({
    ok: false,
    error: "Unable to save phone",
  });
  render(
    <PortalRegistrationReview
      workspace={w}
      patient={w.patients[1]!}
      onClose={vi.fn()}
      refresh={refresh}
    />,
  );
  fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "+12025550101" } });
  fireEvent.click(screen.getByRole("button", { name: "Save phone number" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to save phone");
  expect(screen.getByRole("button", { name: "Verify registration" })).toBeDisabled();
  expect(verifyPortalPatient).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});
it("retains the review dialog when database verification is refused", async () => {
  const w = workspace(),
    refresh = vi.fn();
  vi.mocked(verifyPortalPatient).mockResolvedValueOnce({
    ok: false,
    error: "Registration refused",
  });
  render(
    <PortalRegistrationReview
      workspace={w}
      patient={w.patients[1]!}
      onClose={vi.fn()}
      refresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Verify registration" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Registration refused");
  expect(refresh).not.toHaveBeenCalled();
});
it("checks in a verified patient only after confirming arrival", async () => {
  const refresh = vi.fn();
  vi.mocked(checkInPortalAppointment).mockResolvedValueOnce({ ok: true, queueToken: "Q-007" });
  render(<PortalVisitFlow workspace={workspace()} refresh={refresh} mode="check-in" />);
  fireEvent.click(row("Arjun Test").getByRole("button", { name: "Check in and issue token" }));
  expect(checkInPortalAppointment).not.toHaveBeenCalled();
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Check in" }),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(checkInPortalAppointment).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", appointmentId: "a1" },
  });
});
it("renders the saved token and moves an arrived patient to waiting", async () => {
  const w = workspace(),
    refresh = vi.fn();
  Object.assign(w.appointments[0]!, {
    status: "checked_in",
    queueToken: "Q-007",
    queueDate: clinicDate(new Date(), zone),
  });
  vi.mocked(markPortalAppointmentWaiting).mockResolvedValueOnce({ ok: true });
  render(<PortalVisitFlow workspace={w} refresh={refresh} mode="queue-centre" />);
  expect(screen.getByText("Q-007")).toBeInTheDocument();
  expect(screen.queryByText("Priya Test")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mark waiting" }));
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Mark waiting" }),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(markPortalAppointmentWaiting).toHaveBeenCalledExactlyOnceWith({
    data: { organizationId: "org", appointmentId: "a1" },
  });
});
