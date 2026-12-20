import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalAppointments } from "@/components/sections/PortalAppointments";
import { BookingForm } from "@/components/shared/PortalBookingForm";
import {
  bookPortalAppointment,
  changePortalAppointment,
  registerPortalPatient,
} from "@/lib/portal.functions";
import { calendarDayPlus, candidateSlots, clinicDate } from "@/lib/portal-appointments";
import type { AppRole, PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  bookPortalAppointment: vi.fn(),
  changePortalAppointment: vi.fn(),
  registerPortalPatient: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function workspace(role: AppRole = "operations_staff"): PortalWorkspace {
  return {
    role,
    organization: {
      id: "10000000-0000-4000-8000-000000000001",
      name: "Hospital A",
      isFictional: true,
    },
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
function completeForm(w: PortalWorkspace, scope = screen, fixedPatient = false) {
  if (w.role !== "patient" && !fixedPatient) {
    fireEvent.click(scope.getByRole("button", { name: "Patient" }));
    fireEvent.change(scope.getByLabelText("Search patient"), { target: { value: "PT-1" } });
    fireEvent.click(scope.getByRole("option", { name: /Fictional Patient/ }));
  }
  fireEvent.click(scope.getByRole("button", { name: "Practitioner" }));
  fireEvent.change(scope.getByLabelText("Search practitioner"), {
    target: { value: "general medicine" },
  });
  expect(scope.queryByRole("option", { name: /Not bookable/ })).not.toBeInTheDocument();
  fireEvent.click(scope.getByRole("option", { name: /Dr. Example/ }));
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
  const slot = completeForm(w, dialog as typeof screen);
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Book appointment" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(bookPortalAppointment).toHaveBeenCalledExactlyOnceWith({
    data: {
      organizationId: w.organization.id,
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
        organizationId: "10000000-0000-4000-8000-000000000001",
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

it("filters patients by saved name, ID and contact; keyboard selection does not submit", () => {
  const w = workspace();
  w.patients[0]!.email = "fictional@example.invalid";
  w.patients.push({
    ...w.patients[0]!,
    id: "patient-b",
    recordNumber: "PT-2",
    name: "Other Person",
    email: null,
  });
  render(<BookingForm workspace={w} onSaved={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Patient" }));
  const input = screen.getByRole("combobox", { name: "Search patient" });
  fireEvent.change(input, { target: { value: "fictional@example.invalid" } });
  expect(screen.getByRole("option", { name: /Fictional Patient/ })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /Other Person/ })).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "missing" } });
  expect(screen.getByText("No matching records.")).toBeInTheDocument();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "fictional PT-1" } });
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.getByRole("button", { name: "Patient" })).toHaveTextContent(
    "Fictional Patient · PT-1",
  );
  expect(bookPortalAppointment).not.toHaveBeenCalled();
});
it("registers once from the booking dialog and books the returned patient ID without re-entry", async () => {
  const w = workspace();
  w.patients = [];
  w.appointments = [];
  const refresh = vi.fn();
  vi.mocked(registerPortalPatient).mockResolvedValueOnce({
    ok: true,
    patientId: "new-patient",
    recordNumber: "PT-NEW",
  });
  vi.mocked(bookPortalAppointment).mockResolvedValueOnce({ ok: false, error: "Slot unavailable" });
  vi.mocked(bookPortalAppointment).mockResolvedValueOnce({ ok: true, appointmentId: "new-appt" });
  render(<PortalAppointments workspace={w} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Book new appointment" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Register new patient" }));
  fireEvent.change(dialog.getByLabelText("Full name"), { target: { value: "New Patient" } });
  fireEvent.change(dialog.getByLabelText("Date of birth"), { target: { value: "2000-01-01" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save and book appointment" }));
  await waitFor(() => expect(dialog.getByText("New Patient")).toBeInTheDocument());
  expect(dialog.getByText("PT-NEW")).toBeInTheDocument();
  expect(dialog.queryByLabelText("Full name")).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Patient" })).not.toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  const slot = completeForm(w, dialog as typeof screen, true);
  fireEvent.click(dialog.getByRole("button", { name: "Book appointment" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Slot unavailable");
  expect(dialog.getByText("New Patient")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Book appointment" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(registerPortalPatient).toHaveBeenCalledTimes(1);
  expect(bookPortalAppointment).toHaveBeenLastCalledWith({
    data: {
      organizationId: w.organization.id,
      patientId: "new-patient",
      practitionerId: "doctor-a",
      startsAt: slot.startsAt,
      type: "Consultation",
    },
  });
});
