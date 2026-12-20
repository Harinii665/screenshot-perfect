import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BookingForm, PortalAppointments } from "@/components/sections/PortalAppointments";
import { bookPortalAppointment, changePortalAppointment } from "@/lib/portal.functions";
import { calendarDayPlus, candidateSlots, clinicDate } from "@/lib/portal-appointments";
import type { AppRole, PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  bookPortalAppointment: vi.fn(),
  changePortalAppointment: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function workspace(role: AppRole = "operations_staff"): PortalWorkspace {
  return {
    role,
    organization: { id: "hospital-a", name: "Hospital A", isFictional: true },
    clinic: {
      name: "Fictional A",
      timezone: "Asia/Kolkata",
      opensAt: "09:00",
      closesAt: "17:00",
      workingDays: [1, 2, 3, 4, 5],
      languages: ["English"],
    },
    practitioners: [
      {
        id: "doctor-a",
        name: "Dr. Example",
        specialty: "General Medicine",
        hasAccount: true,
        isActive: true,
        isBookable: true,
        durationMinutes: 30,
      },
      {
        id: "doctor-b",
        name: "Not bookable",
        specialty: "General Medicine",
        hasAccount: false,
        isActive: true,
        isBookable: false,
        durationMinutes: 30,
      },
    ],
    patients: [
      {
        id: "patient-a",
        recordNumber: "PT-1",
        name: "Fictional Patient",
        phone: null,
        email: null,
        registration: "complete",
        hasAccount: true,
      },
    ],
    appointments: [
      {
        id: "appt-a",
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        type: "Consultation A",
        status: "scheduled",
        location: "Room 1",
        patientName: "Fictional Patient",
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
function completeForm(w: PortalWorkspace, scope = screen) {
  if (w.role !== "patient")
    fireEvent.change(scope.getByLabelText("Patient"), { target: { value: "patient-a" } });
  fireEvent.change(scope.getByLabelText("Practitioner"), { target: { value: "doctor-a" } });
  const clinic = w.clinic!;
  const tomorrow = calendarDayPlus(clinicDate(new Date(), clinic.timezone), 1);
  let day = tomorrow;
  while (candidateSlots(clinic, day, 30).length === 0) day = calendarDayPlus(day, 1);
  fireEvent.change(scope.getByLabelText("Date"), { target: { value: day } });
  const slot = candidateSlots(clinic, day, 30)[0]!;
  fireEvent.change(scope.getByLabelText("Requested time"), { target: { value: slot.startsAt } });
  return slot;
}
it("opens one staff booking form and saves only on explicit submission", async () => {
  const w = workspace();
  const refresh = vi.fn();
  vi.mocked(bookPortalAppointment).mockResolvedValueOnce({ ok: true, appointmentId: "new-id" });
  render(<PortalAppointments workspace={w} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Book new appointment" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.queryByRole("option", { name: /Not bookable/ })).not.toBeInTheDocument();
  const slot = completeForm(w, dialog as typeof screen);
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Book appointment" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(bookPortalAppointment).toHaveBeenCalledExactlyOnceWith({
    data: {
      organizationId: "hospital-a",
      patientId: "patient-a",
      practitionerId: "doctor-a",
      startsAt: slot.startsAt,
      type: "Consultation",
    },
  });
});
it("uses the linked patient and displays the database error without refreshing", async () => {
  const w = workspace("patient");
  const onSaved = vi.fn();
  vi.mocked(bookPortalAppointment).mockResolvedValueOnce({
    ok: false,
    error: "That time is no longer available",
  });
  render(<BookingForm workspace={w} onSaved={onSaved} />);
  expect(screen.queryByLabelText("Patient")).not.toBeInTheDocument();
  expect(screen.getByText("Fictional Patient")).toBeInTheDocument();
  completeForm(w);
  fireEvent.click(screen.getByRole("button", { name: "Book appointment" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That time is no longer available");
  expect(onSaved).not.toHaveBeenCalled();
  expect(bookPortalAppointment).toHaveBeenCalledWith({
    data: expect.objectContaining({ patientId: "patient-a" }),
  });
});
it.each(["Confirm", "Cancel appointment"])(
  "requires an explicit confirmation for %s",
  async (action) => {
    const refresh = vi.fn();
    vi.mocked(changePortalAppointment).mockResolvedValueOnce({ ok: true });
    render(<PortalAppointments workspace={workspace()} refresh={refresh} />);
    fireEvent.click(screen.getByRole("button", { name: action }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(changePortalAppointment).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Keep current status" }));
    expect(changePortalAppointment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: action }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: action === "Confirm" ? "Confirm appointment" : "Confirm cancellation",
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(changePortalAppointment).toHaveBeenCalledExactlyOnceWith({
      data: {
        organizationId: "hospital-a",
        appointmentId: "appt-a",
        status: action === "Confirm" ? "confirmed" : "cancelled",
      },
    });
  },
);
it.each(["doctor", "management"] as const)("shows no booking or status buttons for %s", (role) => {
  render(<PortalAppointments workspace={workspace(role)} refresh={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Book new appointment" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
});
