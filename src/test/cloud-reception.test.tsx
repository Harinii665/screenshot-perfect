import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudReception } from "@/components/sections/CloudReception";
import {
  defaultReceptionSettings,
  startCall,
  type DemoCall,
  type Language,
} from "@/lib/receptionist";

const mocks = vi.hoisted(() => ({ useReception: vi.fn(), voice: vi.fn() }));
vi.mock("@/lib/receptionist-store", () => ({ useReception: mocks.useReception }));
vi.mock("@/lib/voice-client", () => ({ voice: mocks.voice }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function mount(
  language: Language,
  onBookingTurn?: import("@/lib/portal-conversation").BookingTurnHandler,
) {
  let call = startCall("test", defaultReceptionSettings, "busy", 0);
  const audio = {
    cloudCode: "test",
    enabled: false,
    speaking: false,
    finishedMessage: null,
    stopSpeech: vi.fn(),
    unlock: vi.fn(),
    replay: vi.fn(),
    setCloudCode: vi.fn(),
  };
  const update = vi.fn((fn: (current: DemoCall, now: number) => DemoCall) => {
    call = fn(call, 1000);
  });
  mocks.useReception.mockReturnValue({ active: call, audio, update });
  render(
    <CloudReception
      language={language}
      languages={["English", "Telugu", "Hindi"]}
      callId="test"
      bookingActive={!!onBookingTurn}
      {...(onBookingTurn ? { onBookingTurn } : {})}
    />,
  );
  return { current: () => call, update };
}

function typeRequest(text: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Fictional request" }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
}

describe("Cloud receptionist multilingual requests", () => {
  it("handles a short Hindi booking transcript without a model request", async () => {
    const { current, update } = mount("Hindi");
    typeRequest("मुझे अप्वॉइंट");
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(current().bookingRequested).toBe(true);
    expect(current().bookingId).toBeUndefined();
    expect(current().messages.at(-1)?.language).toBe("Hindi");
    expect(mocks.voice).not.toHaveBeenCalled();
  });
  it("responds in Telugu to a brief hours request without a model request", async () => {
    const { current, update } = mount("Telugu");
    typeRequest("హాస్పిటల్ టైమింగ్");
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(current().messages.at(-1)?.language).toBe("Telugu");
    expect(current().messages.at(-1)?.text).toContain("నార్త్‌ఫీల్డ్ ఆసుపత్రి");
    expect(mocks.voice).not.toHaveBeenCalled();
  });
  it("retains the request and shows a retry notice if understanding fails", async () => {
    const { update } = mount("Telugu");
    mocks.voice.mockRejectedValueOnce(new Error("502"));
    const question = "ఒకసారి మాట్లాడాలి";
    typeRequest(question);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("request could not be processed"),
    );
    expect(screen.getByRole("textbox", { name: "Fictional request" })).toHaveValue(question);
    expect(update).not.toHaveBeenCalled();
  });
});

it("routes booking details locally without sending them to the language model", async () => {
  const handler = vi.fn(async () => true);
  const { update } = mount("Telugu", handler);
  typeRequest("+12025550101");
  await waitFor(() =>
    expect(handler).toHaveBeenCalledWith(
      "+12025550101",
      "Telugu",
      "unknown",
      expect.any(AbortSignal),
    ),
  );
  expect(mocks.voice).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("shows local request timing without storing or repeating booking details", async () => {
  const handler = vi.fn(async () => true);
  mount("English", handler);
  typeRequest("+12025550101");
  await waitFor(() => expect(screen.getByText("Response timing")).toBeInTheDocument());
  fireEvent.click(screen.getByText("Response timing"));
  expect(screen.getByText("Request processing")).toBeVisible();
  expect(screen.queryByText("Speech recognition")).not.toBeInTheDocument();
  expect(screen.queryByText("+12025550101")).not.toBeInTheDocument();
  expect(mocks.voice).not.toHaveBeenCalled();
});
