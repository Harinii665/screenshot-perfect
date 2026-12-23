import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortalRegistration } from "@/components/sections/PortalRegistration";
import {
  registerPortalPatient,
  bookPortalAppointment,
  updatePortalPatientPhone,
} from "@/lib/portal.functions";
import type { AppRole, PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  registerPortalPatient: vi.fn(),
  bookPortalAppointment: vi.fn(),
  updatePortalPatientPhone: vi.fn(),
  verifyPortalPatient: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const org = "10000000-0000-4000-8000-000000000001";
function workspace(role: AppRole = "operations_staff"): PortalWorkspace {
  return {
    organization: { id: org, name: "Hospital A", isFictional: true },
    role,
    clinic: {
      name: "Fictional Clinic",
      timezone: "Asia/Kolkata",
      opensAt: "09:00",
      closesAt: "17:00",
      workingDays: [1, 2, 3, 4, 5],
      languages: ["English"],
    },
    practitioners: [],
    patients: [
      {
        id: "one",
        name: "Fictional Patient",
        recordNumber: "PT-1",
        birthDate: "1995-04-12",
        phone: null,
        email: null,
        registration: "Complete",
        hasAccount: false,
      },
      {
        id: "two",
        name: "Other Patient",
        recordNumber: "PT-2",
        birthDate: "1989-11-01",
        phone: null,
        email: null,
        registration: "Pending",
        hasAccount: true,
      },
    ],
    appointments: [],
    calls: [],
    callbacks: [],
    analytics: null,
    members: [],
    invitations: [],
    audit: [],
  };
}
it.each(["operations_staff", "administrator"] as const)(
  "shows a single directory filter for %s and filters both registration states",
  (role) => {
    render(<PortalRegistration workspace={workspace(role)} refresh={vi.fn()} />);
    const filter = screen.getByRole("combobox", { name: "Registration status filter" });
    expect(screen.getByRole("list", { name: "Matching patient records" })).not.toContainElement(
      filter,
    );
    fireEvent.change(filter, { target: { value: "pending" } });
    expect(screen.getByText("Other Patient")).toBeInTheDocument();
    expect(screen.queryByText("Fictional Patient")).not.toBeInTheDocument();
    fireEvent.change(filter, { target: { value: "verified" } });
    expect(screen.getByText("Fictional Patient")).toBeInTheDocument();
    expect(screen.queryByText("Other Patient")).not.toBeInTheDocument();
    fireEvent.change(filter, { target: { value: "all" } });
    expect(screen.getByText("Other Patient")).toBeInTheDocument();
    expect(screen.getByText("Fictional Patient")).toBeInTheDocument();
  },
);

it("searches for an existing patient without exposing other hospitals' records", () => {
  render(<PortalRegistration workspace={workspace()} refresh={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Search patients"), { target: { value: "pt-1" } });
  expect(screen.getByText("Fictional Patient")).toBeInTheDocument();
  expect(screen.queryByText("Other Patient")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Search patients"), { target: { value: "absent" } });
  expect(screen.getByText("No matching patient records.")).toBeInTheDocument();
});
it("requires phone, registers without email or account from an explicit submission", async () => {
  const refresh = vi.fn();
  vi.mocked(registerPortalPatient).mockResolvedValueOnce({
    ok: true,
    patientId: "new",
    recordNumber: "PT-NEW",
  });
  render(<PortalRegistration workspace={workspace()} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Register patient" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("button", { name: "Save patient" })).toBeDisabled();
  fireEvent.change(dialog.getByLabelText("Full name"), {
    target: { value: "New Fictional Patient" },
  });
  fireEvent.change(dialog.getByLabelText("Date of birth"), { target: { value: "2000-01-02" } });
  expect(registerPortalPatient).not.toHaveBeenCalled();
  expect(dialog.getByRole("button", { name: "Save patient" })).toBeDisabled();
  fireEvent.change(dialog.getByLabelText("Phone number"), { target: { value: "invalid" } });
  expect(dialog.getByRole("button", { name: "Save patient" })).toBeDisabled();
  fireEvent.change(dialog.getByLabelText("Phone number"), { target: { value: "+1 202 555 0101" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save patient" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(registerPortalPatient).toHaveBeenCalledExactlyOnceWith({
    data: expect.objectContaining({
      organizationId: org,
      name: "New Fictional Patient",
      birthDate: "2000-01-02",
      phone: "+12025550101",
      email: "",
    }),
  });
});
it("keeps an unsuccessful registration open for review", async () => {
  const refresh = vi.fn();
  vi.mocked(registerPortalPatient).mockResolvedValueOnce({
    ok: false,
    error: "Potential duplicate",
  });
  render(<PortalRegistration workspace={workspace()} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Register patient" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Full name"), { target: { value: "Fictional Patient" } });
  fireEvent.change(dialog.getByLabelText("Date of birth"), { target: { value: "1995-04-12" } });
  fireEvent.change(dialog.getByLabelText("Phone number"), { target: { value: "+1 202 555 0101" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save patient" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Potential duplicate");
  expect(refresh).not.toHaveBeenCalled();
  expect(dialog.getByLabelText("Full name")).toHaveValue("Fictional Patient");
});
it.each(["patient", "doctor", "management"] as const)(
  "does not show a registration button for %s",
  (role) => {
    render(<PortalRegistration workspace={workspace(role)} refresh={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Register patient" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Update phone number for/ }),
    ).not.toBeInTheDocument();
  },
);

function bookableWorkspace() {
  const w = workspace();
  w.practitioners = [
    {
      id: "doctor-a",
      name: "Dr. Example",
      specialty: "General Medicine",
      hasAccount: true,
      isActive: true,
      isBookable: true,
      durationMinutes: 30,
    },
  ];
  return w;
}
it("can continue directly from registration to booking and retains registration on closing", async () => {
  const refresh = vi.fn();
  vi.mocked(registerPortalPatient).mockResolvedValueOnce({
    ok: true,
    patientId: "new",
    recordNumber: "PT-NEW",
  });
  render(<PortalRegistration workspace={bookableWorkspace()} refresh={refresh} />);
  fireEvent.click(screen.getByRole("button", { name: "Register patient" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Full name"), {
    target: { value: "New Fictional Patient" },
  });
  fireEvent.change(dialog.getByLabelText("Date of birth"), { target: { value: "2000-01-02" } });
  fireEvent.change(dialog.getByLabelText("Phone number"), { target: { value: "+1 202 555 0101" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save and book appointment" }));
  expect(
    await dialog.findByText("New Fictional Patient", {}, { timeout: 10000 }),
  ).toBeInTheDocument();
  expect(dialog.getByText("PT-NEW")).toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(registerPortalPatient).toHaveBeenCalledTimes(1);
  expect(bookPortalAppointment).not.toHaveBeenCalled();
});
it("can book directly for an existing patient from the directory", async () => {
  render(<PortalRegistration workspace={bookableWorkspace()} refresh={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Book appointment for Other Patient/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Other Patient")).toBeInTheDocument();
  expect(dialog.getByText("PT-2")).toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Patient" })).not.toBeInTheDocument();
  expect(registerPortalPatient).not.toHaveBeenCalled();
});

it("can update an existing complete patient's phone without re-registering", async () => {
  const refresh = vi.fn();
  vi.mocked(updatePortalPatientPhone).mockResolvedValueOnce({ ok: true, phone: "+12025550101" });
  render(<PortalRegistration workspace={workspace()} refresh={refresh} />);
  fireEvent.click(
    screen.getByRole("button", { name: /Update phone number for Fictional Patient/ }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Phone number"), { target: { value: "+1 202 555 0101" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save phone number" }));
  expect(await dialog.findByText("+12025550101")).toBeInTheDocument();
  expect(updatePortalPatientPhone).toHaveBeenCalledExactlyOnceWith({
    data: {
      organizationId: org,
      patientId: "one",
      phone: "+12025550101",
    },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Done" }));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(registerPortalPatient).not.toHaveBeenCalled();
});

it("shows upcoming and historical appointments belonging to the selected patient and keeps booking available", () => {
  const w = bookableWorkspace();
  const appointment = {
    id: "next",
    patientId: "one",
    startsAt: new Date(Date.now() + 86400000).toISOString(),
    patientName: "Fictional Patient",
    practitionerName: "Dr. Upcoming",
    status: "confirmed",
    type: "Consultation",
    location: "Room 1",
  };
  w.appointments = [
    appointment,
    {
      ...appointment,
      id: "past",
      practitionerName: "Dr. Past",
      startsAt: new Date(Date.now() - 86400000).toISOString(),
      status: "completed",
    },
    { ...appointment, id: "other", patientId: "two", practitionerName: "Dr. Another" },
  ];
  render(<PortalRegistration workspace={w} refresh={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Search patients"), { target: { value: "PT-1" } });
  expect(screen.getByText(/Next upcoming appointment/)).toBeInTheDocument();
  expect(screen.getAllByText(/Dr. Upcoming/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByText("View appointments (2)"));
  expect(screen.getByText(/Dr. Past/)).toBeInTheDocument();
  expect(screen.queryByText(/Dr. Another/)).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /Book appointment for Fictional Patient/ }),
  ).toBeEnabled();
});
