import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortalCallCentre, PortalCallbacks } from "@/components/sections/PortalCallCentre";
import {
  logPortalTestCall,
  createPortalLinkedCallback,
  updatePortalCallback,
} from "@/lib/portal.functions";
import { HISTORY_KEY } from "@/lib/receptionist";
import type { PortalWorkspace } from "@/lib/portal-types";

vi.mock("@/lib/portal.functions", () => ({
  logPortalTestCall: vi.fn(),
  createPortalLinkedCallback: vi.fn(),
  updatePortalCallback: vi.fn(),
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
