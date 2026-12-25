import { cleanup, render, waitFor, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { range7, callLabel } from "@/lib/activity7";
import {
  answerCall,
  startCall,
  tickCall,
  requestTransfer,
  defaultReceptionSettings,
} from "@/lib/receptionist";
import { CloudReception } from "@/components/sections/CloudReception";
import { CallbackContact } from "@/components/sections/Continuity";
import type { PortalWorkspace } from "@/lib/portal-types";
const m = vi.hoisted(() => ({ voice: vi.fn(), reception: vi.fn(), action: vi.fn() }));
vi.mock("@/lib/voice-client", () => ({ voice: m.voice }));
vi.mock("@/lib/receptionist-store", () => ({ useReception: m.reception }));
vi.mock("@/lib/continuity.functions", () => ({ careAction: m.action }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("computes inclusive rolling week across a year boundary", () => {
  expect(range7("week", "2027-01-02", "", "").from).toBe("2026-12-27");
  expect(range7("month", "2027-01-02", "", "").from).toBe("2027-01-01");
  expect(range7("custom", "", "2027-01-01", "2026-01-01").invalid).toBe(true);
});
it("distinguishes an ended booking enquiry from a booked appointment", () => {
  expect(callLabel("booking", "completed", null, null)).toBe("Booking incomplete");
  expect(callLabel("booking", "completed", null, "Appointment booking unconfirmed")).toBe(
    "Booking unconfirmed",
  );
  expect(callLabel("booking", "completed", null, "Appointment booked during call")).toBe(
    "Appointment booked",
  );
});
it("honours clinic routing and handover", () => {
  const cfg = { ...defaultReceptionSettings, timeout: 14 };
  const call = startCall("x", cfg, "normal", 0);
  expect(tickCall(call, 13999).status).toBe("ringing");
  expect(tickCall(call, 14000).status).toBe("ai");
  for (const scenario of ["busy", "closed"] as const) {
    const ai = startCall("y", cfg, scenario, 0);
    expect(ai.status).toBe("ai");
    expect(answerCall(requestTransfer(ai, 2), 4).status).toBe("human");
  }
});
it("starts private voice once and cancels the pending check on handover", async () => {
  const audio = { cloudCode: "", stopSpeech: vi.fn(), setCloudCode: vi.fn() };
  m.reception.mockReturnValue({
    audio,
    active: startCall("x", defaultReceptionSettings, "busy", 0),
  });
  m.voice.mockImplementation(() => new Promise(() => {}));
  const ui = render(
    <CloudReception
      language="English"
      languages={["English"]}
      privateOrg="test"
      autoVoice
      callId="x"
    />,
  );
  await waitFor(() => expect(m.voice).toHaveBeenCalledTimes(1));
  expect(m.voice.mock.calls[0]![0]).toBe("org:test");
  ui.unmount();
  expect(m.voice.mock.calls[0]![3].aborted).toBe(true);
});
it("requires consent and clears contact fields on withdrawal", () => {
  render(
    <CallbackContact
      w={{ organization: { id: "test" } } as PortalWorkspace}
      id="call"
      done={vi.fn()}
    />,
  );
  expect(screen.queryByLabelText("Caller name")).toBeNull();
  fireEvent.click(screen.getByLabelText(/Caller agreed/));
  fireEvent.change(screen.getByLabelText("Caller name"), { target: { value: "Demo" } });
  fireEvent.click(screen.getByLabelText(/Caller agreed/));
  expect(screen.queryByDisplayValue("Demo")).toBeNull();
  expect(m.action).not.toHaveBeenCalled();
});
