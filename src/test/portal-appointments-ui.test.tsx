import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortalAppointments } from "@/components/sections/PortalAppointments";
import { BookingForm } from "@/components/shared/PortalBookingForm";
import {
  bookPortalAppointment,
  changePortalAppointment,
  registerPortalPatient,
  getPortalAvailability,
} from "@/lib/portal.functions";
import {
  buildMonthAvailability,
  calendarDayPlus,
  candidateSlots,
  clinicDate,
  type AvailabilityRequest,
} from "@/lib/portal-appointments";
import type { AppRole, PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  bookPortalAppointment: vi.fn(),
  changePortalAppointment: vi.fn(),
  registerPortalPatient: vi.fn(),
  getPortalAvailability: vi.fn(),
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
beforeEach(() => {
  vi.mocked(getPortalAvailability).mockImplementation(async (options) => ({
    ok: true,
    ...buildMonthAvailability(
      workspace().clinic!,
      (options as { data: AvailabilityRequest }).data.month,
      30,
      [],
    ),
  }));
});
function dateLabel(day: string) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));
}
async function completeForm(w: PortalWorkspace, scope = screen, fixedPatient = false) {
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
  const slot = candidateSlots(clinic, day, 30)[0]!;
  if (w.role === "patient") {
    fireEvent.change(scope.getByLabelText("Date"), { target: { value: day } });
    fireEvent.change(scope.getByLabelText("Requested time"), { target: { value: slot.startsAt } });
  } else {
    await scope.findByRole("group", { name: "Appointment dates" }, { timeout: 10000 });
    if (day.slice(0, 7) !== clinicDate(new Date(), clinic.timezone).slice(0, 7)) {
      fireEvent.click(scope.getByRole("button", { name: "Next month" }));
    }
    fireEvent.click(
      await scope.findByRole(
        "button",
        { name: new RegExp(dateLabel(day) + " — .*available") },
        { timeout: 10000 },
      ),
    );
    fireEvent.click(scope.getByRole("button", { name: slot.label + " — Available" }));
  }
  return slot;
}
it("opens one staff booking form and saves only on explicit submission", async () => {
  const w = workspace();
  const refresh = vi.fn();
  vi.mocked(bookPortalAppointment).mockResolvedValueOnce({ ok: true, appointmentId: "new-id" });
  render(<PortalAppointments workspace={w} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Book new appointment" }));
  const dialog = within(await screen.findByRole("dialog"));
  const slot = await completeForm(w, dialog as typeof screen);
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
  await completeForm(w);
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
  fireEvent.change(dialog.getByLabelText("Phone number"), { target: { value: "+1 202 555 0101" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save and book appointment" }));
  await waitFor(() => expect(dialog.getByText("New Patient")).toBeInTheDocument());
  expect(dialog.getByText("PT-NEW")).toBeInTheDocument();
  expect(dialog.queryByLabelText("Full name")).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Patient" })).not.toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  const slot = await completeForm(w, dialog as typeof screen, true);
  fireEvent.click(dialog.getByRole("button", { name: "Book appointment" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Slot unavailable");
  expect(dialog.getByText("New Patient")).toBeInTheDocument();
  fireEvent.click(
    await dialog.findByRole("button", { name: slot.label + " — Available" }, { timeout: 10000 }),
  );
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

it("disables closed dates and overlapping appointments before submission", async () => {
  const w = workspace();
  const clinic = w.clinic!;
  const today = clinicDate(new Date(), clinic.timezone);
  let day = calendarDayPlus(today, 1);
  while (!candidateSlots(clinic, day, 30).length) day = calendarDayPlus(day, 1);
  const booked = candidateSlots(clinic, day, 30)[0]!;
  vi.mocked(getPortalAvailability).mockImplementation(async (options) => ({
    ok: true,
    ...buildMonthAvailability(clinic, (options as { data: AvailabilityRequest }).data.month, 30, [
      {
        startsAt: booked.startsAt,
        endsAt: new Date(Date.parse(booked.startsAt) + 30 * 60000).toISOString(),
      },
    ]),
  }));
  render(<BookingForm workspace={w} onSaved={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Patient" }));
  fireEvent.click(screen.getByRole("option", { name: /Fictional Patient/ }));
  fireEvent.click(screen.getByRole("button", { name: "Practitioner" }));
  fireEvent.click(screen.getByRole("option", { name: /Dr. Example/ }));
  await screen.findByRole("group", { name: "Appointment dates" }, { timeout: 10000 });
  if (day.slice(0, 7) !== today.slice(0, 7))
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
  fireEvent.click(
    await screen.findByRole(
      "button",
      { name: new RegExp(dateLabel(day) + " — .*available") },
      { timeout: 10000 },
    ),
  );
  expect(screen.getByRole("button", { name: booked.label + " — Unavailable" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Book appointment" })).toBeDisabled();
  expect(
    screen
      .getAllByRole("button", { name: /Clinic closed/ })
      .every((b) => (b as HTMLButtonElement).disabled),
  ).toBe(true);
  expect(bookPortalAppointment).not.toHaveBeenCalled();
});
it("fails closed when availability cannot be loaded", async () => {
  vi.mocked(getPortalAvailability).mockResolvedValueOnce({
    ok: false,
    error: "Availability could not be checked.",
  });
  render(<BookingForm workspace={workspace()} onSaved={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Patient" }));
  fireEvent.click(screen.getByRole("option", { name: /Fictional Patient/ }));
  fireEvent.click(screen.getByRole("button", { name: "Practitioner" }));
  fireEvent.click(screen.getByRole("option", { name: /Dr. Example/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Availability could not be checked.");
  expect(screen.getByRole("button", { name: "Book appointment" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Refresh availability" })).toBeEnabled();
  expect(bookPortalAppointment).not.toHaveBeenCalled();
});

it("finds a saved patient by ID and combines search, date, department and status filters", () => {
  const w = workspace();
  w.departments = [
    { id: "department-a", name: "General Medicine" },
    { id: "department-b", name: "Cardiology" },
  ];
  const initial = w.appointments[0]!;
  const today = clinicDate(new Date(), w.clinic!.timezone);
  const tomorrow = calendarDayPlus(today, 1);
  w.appointments = [
    {
      ...initial,
      startsAt: tomorrow + "T05:00:00Z",
      patientName: "Arjun Test",
      patientRecordNumber: "PT-202",
      practitionerId: "doctor-a",
      departmentId: "department-a",
      departmentName: "General Medicine",
      status: "confirmed",
    },
    {
      ...initial,
      id: "appt-b",
      startsAt: tomorrow + "T06:00:00Z",
      patientName: "Priya Test",
      patientRecordNumber: "PT-203",
      practitionerName: "Dr. Other",
      practitionerId: "doctor-b",
      departmentId: "department-b",
      departmentName: "Cardiology",
    },
  ];
  render(<PortalAppointments workspace={w} refresh={vi.fn()} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Search appointments" }), {
    target: { value: "pt-202" },
  });
  expect(screen.getByText(/Arjun Test · PT-202/)).toBeInTheDocument();
  expect(screen.queryByText(/Priya Test · PT-203/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Department"), { target: { value: "department-b" } });
  expect(screen.getByText("No matching appointments.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Department"), { target: { value: "department-a" } });
  fireEvent.change(screen.getByLabelText("Status"), { target: { value: "confirmed" } });
  fireEvent.click(screen.getByRole("button", { name: "Tomorrow" }));
  expect(screen.getByText(/Arjun Test · PT-202/)).toBeInTheDocument();
  expect(screen.getByText("1 of 2 loaded appointments match")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByText(/Priya Test · PT-203/)).toBeInTheDocument();
  expect(screen.getByText("2 of 2 loaded appointments match")).toBeInTheDocument();
});

it("paginates large lists and searches across pages, not just the visible cards", () => {
  const w = workspace();
  const a = w.appointments[0]!;
  w.appointments = Array.from({ length: 36 }, (_, i) => ({
    ...a,
    id: "apt-" + String(i).padStart(3, "0"),
    patientName: "Test Patient " + i,
    patientRecordNumber: "PT-" + (1000 + i),
    startsAt: new Date(Date.now() + (i + 1) * 86400000).toISOString(),
  }));
  w.appointmentsTotal = 40;
  render(<PortalAppointments workspace={w} refresh={vi.fn()} />);
  expect(screen.queryByText(/Test Patient 35 · PT-1035/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next page of upcoming appointments" }));
  expect(screen.getByText(/Test Patient 35 · PT-1035/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Previous page of upcoming appointments" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Search appointments" }), {
    target: { value: "PT-1035" },
  });
  expect(screen.getByText(/Test Patient 35 · PT-1035/)).toBeInTheDocument();
  expect(screen.getByText(/Loaded 36 of 40 authorised appointments/)).toBeInTheDocument();
});

it("books a follow-up through the existing live booking form with a fixed saved type", async () => {
  const w = workspace();
  const refresh = vi.fn();
  vi.mocked(bookPortalAppointment).mockResolvedValueOnce({
    ok: true,
    appointmentId: "new-follow-up",
  });
  render(<PortalAppointments workspace={w} refresh={refresh} mode="follow-ups" />);
  expect(screen.queryByText("Consultation A")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Book follow-up appointment" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByLabelText("Appointment type")).toHaveValue("Follow-up consultation");
  expect(dialog.getByLabelText("Appointment type")).toHaveAttribute("readonly");
  expect(dialog.queryByRole("button", { name: "Register new patient" })).not.toBeInTheDocument();
  const slot = await completeForm(w, dialog as typeof screen);
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Book appointment" }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(bookPortalAppointment).toHaveBeenCalledWith({
    data: {
      organizationId: w.organization.id,
      patientId: "patient-a",
      practitionerId: "doctor-a",
      startsAt: slot.startsAt,
      type: "Follow-up consultation",
    },
  });
});

it("shows only assigned follow-up bookings to a doctor, without booking actions", () => {
  const w = workspace("doctor");
  const a = w.appointments[0]!;
  w.ownPractitionerIds = ["doctor-a"];
  w.appointments = [
    {
      ...a,
      id: "a1",
      patientId: "patient-a",
      practitionerId: "doctor-a",
      type: "Follow-up consultation",
    },
    {
      ...a,
      id: "a2",
      patientId: "patient-a",
      practitionerId: "doctor-b",
      type: "Other doctor follow-up",
    },
    { ...a, id: "a3", patientId: "patient-a", practitionerId: "doctor-a", type: "Consultation A" },
  ];
  render(<PortalAppointments workspace={w} refresh={vi.fn()} mode="follow-ups" />);
  expect(screen.getByText("Follow-up consultation")).toBeInTheDocument();
  expect(screen.queryByText("Other doctor follow-up")).not.toBeInTheDocument();
  expect(screen.queryByText("Consultation A")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Book follow-up appointment" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Cancel appointment" })).not.toBeInTheDocument();
});
it("patient follow-up view filters unrelated records", () => {
  const w = workspace("patient");
  const a = w.appointments[0]!;
  w.appointments = [
    { ...a, id: "own", patientId: "patient-a", type: "Follow-up consultation" },
    { ...a, id: "other", patientId: "patient-other", type: "Unrelated follow-up" },
    { ...a, id: "notfollowup", patientId: "patient-a", type: "Consultation A" },
  ];
  render(<PortalAppointments workspace={w} refresh={vi.fn()} mode="follow-ups" />);
  expect(screen.getByText("Follow-up consultation")).toBeInTheDocument();
  expect(screen.queryByText("Unrelated follow-up")).not.toBeInTheDocument();
  expect(screen.queryByText("Consultation A")).not.toBeInTheDocument();
});

it("warns about a loaded same-day visit but permits another non-overlapping booking", async () => {
  const w = workspace("patient");
  const day = calendarDayPlus(clinicDate(new Date(), w.clinic!.timezone), 1);
  let target = day;
  while (!candidateSlots(w.clinic!, target, 30).length) target = calendarDayPlus(target, 1);
  const slots = candidateSlots(w.clinic!, target, 30);
  w.appointments = [
    {
      ...w.appointments[0]!,
      patientId: w.patients[0]!.id,
      practitionerId: "doctor-a",
      startsAt: slots[0]!.startsAt,
    },
  ];
  const saved = vi.fn();
  vi.mocked(bookPortalAppointment).mockResolvedValue({ ok: true, appointmentId: "second" });
  render(<BookingForm workspace={w} onSaved={saved} />);
  fireEvent.click(screen.getByRole("button", { name: "Practitioner" }));
  fireEvent.click(screen.getByRole("option", { name: /Dr. Example/ }));
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: target } });
  expect(screen.getByText("Existing appointments on this date")).toBeInTheDocument();
  expect(screen.getByText(/same practitioner/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Requested time"), {
    target: { value: slots[1]!.startsAt },
  });
  expect(screen.getByRole("button", { name: "Book appointment" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Book appointment" }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith("second"));
});
