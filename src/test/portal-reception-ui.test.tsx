import { clinicDate, calendarDayPlus, clinicInstant } from "@/lib/portal-appointments";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortalCallCentre, PortalCallbacks } from "@/components/sections/PortalCallCentre";
import {
  logPortalTestCall,
  createPortalLinkedCallback,
  updatePortalCallback,
  matchPortalBookingPatient,
  getPortalAvailability,
  bookPortalAppointment,
  registerPortalPatient,
  understandPortalReception,
} from "@/lib/portal.functions";
import { HISTORY_KEY } from "@/lib/receptionist";
import type { PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  logPortalTestCall: vi.fn(),
  createPortalLinkedCallback: vi.fn(),
  updatePortalCallback: vi.fn(),
  matchPortalBookingPatient: vi.fn(),
  getPortalAvailability: vi.fn(),
  bookPortalAppointment: vi.fn(),
  registerPortalPatient: vi.fn(),
  understandPortalReception: vi.fn(),
}));
vi.mock("@/components/sections/CloudReception", () => ({ CloudReception: () => null }));
vi.mock("@/components/shared/PortalPatientDialog", () => ({
  PortalPatientDialog: () => <div>Real organisation booking dialog</div>,
}));
vi.mock("@/lib/receptionist-audio", () => ({
  useReceptionAudio: () => ({
    enabled: true,
    setEnabled: vi.fn(),
    unlock: vi.fn(),
    notice: "",
    cloudCode: "",
    stopSpeech: vi.fn(),
    replay: vi.fn(),
  }),
}));
const org = "10000000-0000-4000-8000-000000000001";
const patientId = "30000000-0000-4000-8000-000000000003";
const callId = "40000000-0000-4000-8000-000000000004";
const cbId = "50000000-0000-4000-8000-000000000005";
const workspace: PortalWorkspace = {
  role: "operations_staff",
  organization: { id: org, name: "Test Hospital", isFictional: true },
  clinic: {
    name: "Test Hospital",
    timezone: "Asia/Kolkata",
    opensAt: "09:00",
    closesAt: "17:00",
    workingDays: [1, 2, 3, 4, 5],
    languages: ["English", "Hindi", "Telugu"],
  },
  practitioners: [],
  patients: [
    {
      id: patientId,
      recordNumber: "PT-123",
      name: "Arjun Test",
      phone: "+12025550101",
      email: null,
      registration: "complete",
      hasAccount: false,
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
beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
it("saves a private simulated call with no transcript and leaves public demo history untouched", async () => {
  localStorage.setItem(HISTORY_KEY, "sentinel demo data");
  vi.mocked(logPortalTestCall).mockResolvedValue({ ok: true, callId });
  const refresh = vi.fn();
  render(<PortalCallCentre workspace={workspace} refresh={refresh} />);
  fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
  fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
  fireEvent.change(screen.getByLabelText("Type a request instead"), {
    target: { value: "What are the clinic opening hours?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  fireEvent.click(screen.getByRole("button", { name: "End call" }));
  fireEvent.click(screen.getByLabelText("Enquiry resolved during test"));
  fireEvent.click(screen.getByRole("button", { name: "Save call record" }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(logPortalTestCall).toHaveBeenCalledWith({
    data: expect.objectContaining({
      organizationId: org,
      language: "English",
      status: "completed",
      topics: ["hours"],
      resolved: true,
    }),
  });
  expect(JSON.stringify(vi.mocked(logPortalTestCall).mock.calls)).not.toContain(
    "What are the clinic",
  );
  expect(localStorage.getItem(HISTORY_KEY)).toBe("sentinel demo data");
});
it("creates a callback for an existing patient with their saved phone", async () => {
  vi.mocked(createPortalLinkedCallback).mockResolvedValue({
    ok: true,
    callbackId: cbId,
    historyUpdated: true,
  });
  const refresh = vi.fn();
  render(
    <PortalCallCentre
      workspace={{
        ...workspace,
        calls: [
          {
            id: callId,
            startedAt: "2026-12-21T03:30:00Z",
            language: "Hindi",
            status: "callback",
            category: "callback",
            outcome: null,
            handoverNotes:
              "Browser test call 20000000-0000-4000-8000-000000000002 · Topics: callback",
          },
        ],
      }}
      refresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Create callback request" }));
  fireEvent.change(screen.getByLabelText("Search patients"), { target: { value: "Arjun" } });
  fireEvent.change(screen.getByLabelText("Patient", { exact: true }), {
    target: { value: patientId },
  });
  expect(screen.getByText("Saved contact: +12025550101")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save callback request" }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(createPortalLinkedCallback).toHaveBeenCalledWith({
    data: expect.objectContaining({ organizationId: org, callId, patientId }),
  });
});
it("allows staff to resolve an open callback with confirmation", async () => {
  vi.mocked(updatePortalCallback).mockResolvedValue({ ok: true });
  const refresh = vi.fn();
  render(
    <PortalCallbacks
      workspace={{
        ...workspace,
        callbacks: [
          {
            id: cbId,
            callId,
            callerName: "Arjun Test",
            callerPhone: "+12025550101",
            status: "pending",
            preferredTime: null,
            reason: "Callback",
          },
        ],
      }}
      refresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Mark resolved" }));
  fireEvent.click(screen.getByRole("alertdialog").querySelector("button:last-child")!);
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(updatePortalCallback).toHaveBeenCalledWith({
    data: { organizationId: org, callbackId: cbId, status: "resolved" },
  });
});
it("does not expose the call simulator to a patient", () => {
  const { container } = render(
    <PortalCallCentre workspace={{ ...workspace, role: "patient" }} refresh={vi.fn()} />,
  );
  expect(container).toBeEmptyDOMElement();
});

it.each(["confirm", "button", "cancel", "staff"])(
  "requires explicit appointment confirmation and supports interruption: %s",
  async (mode) => {
    const doctor = {
      id: "60000000-0000-4000-8000-000000000006",
      name: "Dr. Elena Marsh",
      specialty: "General Medicine",
      hasAccount: true,
      isActive: true,
      isBookable: true,
      durationMinutes: 30,
    };
    const date = calendarDayPlus(clinicDate(new Date(), "Asia/Kolkata"), 1);
    const startsAt = clinicInstant(date, "10:00", "Asia/Kolkata")!.toISOString();
    vi.mocked(matchPortalBookingPatient).mockResolvedValue({ ok: true, patientId });
    vi.mocked(getPortalAvailability).mockResolvedValue({
      ok: true,
      month: date.slice(0, 7),
      durationMinutes: 30,
      days: [{ date, state: "available", slots: [{ label: "10:00", startsAt, available: true }] }],
    });
    vi.mocked(bookPortalAppointment).mockResolvedValue({
      ok: true,
      appointmentId: "70000000-0000-4000-8000-000000000007",
    });
    vi.mocked(logPortalTestCall).mockResolvedValue({ ok: true, callId });
    const refresh = vi.fn();
    render(
      <PortalCallCentre workspace={{ ...workspace, practitioners: [doctor] }} refresh={refresh} />,
    );
    fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
    fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
    async function send(value: string, reply: RegExp) {
      fireEvent.change(screen.getByLabelText("Type a request instead"), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Send request" }));
      await waitFor(() => expect(screen.getAllByText(reply).length).toBeGreaterThan(0));
      await waitFor(() =>
        expect(screen.getByLabelText("Type a request instead")).not.toBeDisabled(),
      );
    }
    await send(
      "I want to book an appointment",
      /Please say or type the patient.s registered full name/,
    );
    await send("Arjun Test", /Please say or type the registered phone number/);
    await send("+12025550101", /Now give the date of birth/);
    await send("12-08-2000", /Choose a doctor by number/);
    expect(matchPortalBookingPatient).toHaveBeenCalledWith({
      data: {
        organizationId: org,
        name: "Arjun Test",
        phone: "+12025550101",
        birthDate: "2000-08-12",
      },
    });
    expect(screen.queryByText("Arjun Test", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("+12025550101")).not.toBeInTheDocument();
    expect(screen.queryByText("12-08-2000", { exact: true })).not.toBeInTheDocument();
    await send("1", /Which date/);
    await send("tomorrow", /Choose a listed time/);
    await send("1", /Nothing is booked yet/);
    expect(bookPortalAppointment).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    if (mode === "cancel" || mode === "staff") {
      if (mode === "cancel")
        await send("I don't want to make an appointment.", /stopped this booking/);
      else {
        fireEvent.change(screen.getByLabelText("Type a request instead"), {
          target: { value: "मुझे रिसेप्शन से बात करनी है।" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Send request" }));
        fireEvent.click(await screen.findByRole("button", { name: "Answer as staff" }));
        expect(screen.queryByLabelText("Type a request instead")).toBeNull();
      }
      expect(screen.queryByRole("button", { name: "Confirm appointment" })).toBeNull();
      expect(bookPortalAppointment).not.toHaveBeenCalled();
      return;
    }
    if (mode === "button") {
      fireEvent.click(screen.getByRole("button", { name: "Confirm appointment" }));
      await screen.findByText(/Your appointment has been booked successfully/);
    } else await send("confirm", /Your appointment has been booked successfully/);
    expect(bookPortalAppointment).toHaveBeenCalledTimes(1);
    expect(bookPortalAppointment).toHaveBeenCalledWith({
      data: {
        organizationId: org,
        patientId,
        practitionerId: doctor.id,
        startsAt,
        type: "Consultation",
      },
    });
    expect(screen.getByRole("button", { name: "End call" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
    await send("I want to book an appointment", /Your appointment has been booked successfully/);
    expect(bookPortalAppointment).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "End call" }));
    fireEvent.click(screen.getByRole("button", { name: "Save call record" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(logPortalTestCall).toHaveBeenCalledWith({
      data: expect.objectContaining({ bookedDuringCall: true, topics: ["booking"] }),
    });
    expect(JSON.stringify(vi.mocked(logPortalTestCall).mock.calls)).not.toContain("+12025550101");
  },
);

it.each(["button", "confirm"])(
  "reviews new fictional registration privately before saving through %s",
  async (mode) => {
    const doctor = {
      id: "60000000-0000-4000-8000-000000000006",
      name: "Dr. Elena Marsh",
      specialty: "General Medicine",
      hasAccount: true,
      isActive: true,
      isBookable: true,
      durationMinutes: 30,
    };
    const newId = "80000000-0000-4000-8000-000000000008";
    vi.mocked(registerPortalPatient).mockResolvedValue({
      ok: true,
      patientId: newId,
      recordNumber: "PT-TEST",
    });
    const refresh = vi.fn();
    render(
      <PortalCallCentre workspace={{ ...workspace, practitioners: [doctor] }} refresh={refresh} />,
    );
    fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
    fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
    async function send(value: string, reply: RegExp) {
      fireEvent.change(screen.getByLabelText("Type a request instead"), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Send request" }));
      await waitFor(() => expect(screen.getAllByText(reply).length).toBeGreaterThan(0));
      await waitFor(() =>
        expect(screen.getByLabelText("Type a request instead")).not.toBeDisabled(),
      );
    }
    await send(
      "I want to book an appointment",
      /Please say or type the patient.s registered full name/,
    );
    await send("I am a new patient", /say or type the full name/i);
    await send("New Fictional Patient", /new patient's phone number/);
    await send(
      "plus one two zero two five five five zero one zero one",
      /Now give the date of birth/,
    );
    await send("12 August 2000", /Review fictional registration/);
    expect(screen.getByText("New Fictional Patient", { exact: true })).toBeInTheDocument();
    expect(registerPortalPatient).not.toHaveBeenCalled();
    if (mode === "button") {
      fireEvent.click(screen.getByRole("button", { name: "Confirm registration" }));
      await screen.findByText(/Patient registered. Registration review is still pending/);
    } else await send("confirm", /Patient registered. Registration review is still pending/);
    expect(registerPortalPatient).toHaveBeenCalledWith({
      data: {
        organizationId: org,
        name: "New Fictional Patient",
        phone: "+12025550101",
        birthDate: "2000-08-12",
      },
    });
    expect(screen.queryByText("New Fictional Patient", { exact: true })).not.toBeInTheDocument();
    expect(bookPortalAppointment).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "End call" })).toBeEnabled();
  },
);

it("uses optional AI understanding for an unfamiliar administrative phrase but not identity turns", async () => {
  vi.mocked(understandPortalReception).mockResolvedValue({ ok: true, intent: "hours" });
  render(<PortalCallCentre workspace={workspace} refresh={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
  fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
  fireEvent.click(screen.getByLabelText(/AI understanding of fictional administrative requests/));
  fireEvent.change(screen.getByLabelText("Type a request instead"), {
    target: { value: "When can I drop by your reception?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  await waitFor(() =>
    expect(understandPortalReception).toHaveBeenCalledWith({
      data: {
        organizationId: org,
        language: "English",
        text: "When can I drop by your reception?",
        fictionalOnly: true,
      },
    }),
  );
  await screen.findByText(/demo reception is open/);
  expect(bookPortalAppointment).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Type a request instead"), {
    target: { value: "12-09-2000" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(understandPortalReception).toHaveBeenCalledTimes(1);
});

it("routes an AI-inferred booking into the existing confirmation workflow without sending patient identity to AI", async () => {
  vi.mocked(understandPortalReception).mockResolvedValue({ ok: true, intent: "booking" });
  const doctor = {
    id: "60000000-0000-4000-8000-000000000006",
    name: "Dr. Elena Marsh",
    specialty: "General Medicine",
    hasAccount: true,
    isActive: true,
    isBookable: true,
    durationMinutes: 30,
  };
  const date = calendarDayPlus(clinicDate(new Date(), "Asia/Kolkata"), 1);
  const startsAt = clinicInstant(date, "10:00", "Asia/Kolkata")!.toISOString();
  vi.mocked(matchPortalBookingPatient).mockResolvedValue({ ok: true, patientId });
  vi.mocked(getPortalAvailability).mockResolvedValue({
    ok: true,
    month: date.slice(0, 7),
    durationMinutes: 30,
    days: [{ date, state: "available", slots: [{ label: "10:00", startsAt, available: true }] }],
  });
  render(
    <PortalCallCentre workspace={{ ...workspace, practitioners: [doctor] }} refresh={vi.fn()} />,
  );
  fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
  fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
  fireEvent.click(screen.getByLabelText(/AI understanding of fictional administrative requests/));
  async function send(value: string, reply: RegExp) {
    fireEvent.change(screen.getByLabelText("Type a request instead"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText(reply);
    await waitFor(() => expect(screen.getByLabelText("Type a request instead")).not.toBeDisabled());
  }
  await send(
    "Could you fit me in for a fresh visit tomorrow morning?",
    /Please say or type the patient.s registered full name/,
  );
  await send("Arjun Test", /Please say or type the registered phone number/);
  await send("+12025550101", /Now give the date of birth/);
  await send("12 August 2000", /Choose a doctor by number/);
  await send("1", /You requested this date/);
  expect(screen.getByText(new RegExp(date + " · morning"))).toBeInTheDocument();
  await send("yes", /Choose a listed time/);
  expect(getPortalAvailability).toHaveBeenCalledWith({
    data: expect.objectContaining({
      patientId,
      practitionerId: doctor.id,
      month: date.slice(0, 7),
    }),
  });
  expect(understandPortalReception).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(vi.mocked(understandPortalReception).mock.calls)).not.toContain(
    "Arjun Test",
  );
  expect(bookPortalAppointment).not.toHaveBeenCalled();
});

it("retains the caller turn, enquiry and transcript through staff handover and saving", async () => {
  vi.mocked(logPortalTestCall).mockResolvedValue({ ok: true, callId });
  render(<PortalCallCentre workspace={workspace} refresh={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
  fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
  fireEvent.change(screen.getByLabelText("Type a request instead"), {
    target: { value: "I want to speak to a human" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  await screen.findByRole("button", { name: "Answer as staff" });
  expect(screen.getByRole("region", { name: "Enquiry summary" })).toHaveTextContent(
    "1 caller turn",
  );
  fireEvent.click(screen.getByRole("button", { name: "Answer as staff" }));
  expect(screen.getByRole("region", { name: "Enquiry summary" })).toHaveTextContent(
    "Staff assistance",
  );
  expect(screen.getByText("I want to speak to a human")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "End call" }));
  expect(screen.getByRole("region", { name: "Enquiry summary" })).toHaveTextContent(
    "1 caller turn",
  );
  fireEvent.click(screen.getByLabelText("Enquiry resolved during test"));
  fireEvent.click(screen.getByRole("button", { name: "Save call record" }));
  await waitFor(() =>
    expect(logPortalTestCall).toHaveBeenCalledWith({
      data: expect.objectContaining({
        humanHandled: true,
        transferRequested: true,
        topics: ["staff"],
      }),
    }),
  );
});

it("shows the current resolved callback status alongside the original call status", () => {
  render(
    <PortalCallCentre
      workspace={{
        ...workspace,
        calls: [
          {
            id: callId,
            startedAt: "2026-12-21T03:30:00Z",
            language: "English",
            status: "callback",
            category: "callback",
            outcome: "callback_scheduled",
            handoverNotes: null,
          },
        ],
        callbacks: [
          {
            id: cbId,
            callId,
            callerName: "Arjun Test",
            callerPhone: "+12025550101",
            reason: null,
            preferredTime: null,
            status: "resolved",
          },
        ],
      }}
      refresh={vi.fn()}
    />,
  );
  expect(screen.getByText("Callback requested", { selector: "span" })).toBeInTheDocument();
  expect(screen.getByText("Linked callback status:")).toBeInTheDocument();
  expect(screen.getByText("Resolved", { selector: "span" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Create callback request" })).not.toBeInTheDocument();
});

it("keeps a booking through clinic hours and disabled handover, without model or booking writes", async () => {
  const clinic = {
    ...workspace.clinic!,
    reception: {
      mode: "hybrid" as const,
      timeout: 25,
      overflow: true,
      afterHours: true,
      handover: false,
      callback: false,
      languageSwitch: true,
      defaultLanguage: "English" as const,
      greetings: {},
    },
  };
  const doctor = {
    id: "doctor-one",
    name: "Dr. Test",
    specialty: "General",
    isActive: true,
    isBookable: true,
    hasAccount: true,
    durationMinutes: 30,
  };
  render(
    <PortalCallCentre
      workspace={{ ...workspace, clinic, practitioners: [doctor] }}
      refresh={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: "busy" } });
  fireEvent.click(screen.getByRole("button", { name: "Start simulated call" }));
  fireEvent.click(screen.getByLabelText(/AI understanding of fictional administrative requests/));
  async function send(text: string, reply: RegExp) {
    fireEvent.change(screen.getByLabelText("Type a request instead"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText(reply);
    await waitFor(() => expect(screen.getByLabelText("Type a request instead")).toBeEnabled());
  }
  await send("Can I see a doctor tomorrow morning?", /registered full name/);
  await send(
    "What time do you close?",
    /Test Hospital demo reception is open.*registered full name/,
  );
  await send("Can I talk to a person?", /option is disabled/);
  await send("Arjun Test", /registered phone number/);
  expect(screen.queryByText("Arjun Test")).toBeNull();
  expect(understandPortalReception).not.toHaveBeenCalled();
  expect(bookPortalAppointment).not.toHaveBeenCalled();
});
