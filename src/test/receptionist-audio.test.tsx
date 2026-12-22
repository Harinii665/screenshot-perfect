import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReceptionAudio } from "@/lib/receptionist-audio";
import { bookingPrompt, nextBookingVoicePrompt } from "@/lib/portal-conversation";
import { defaultReceptionSettings, startCall, type DemoCall } from "@/lib/receptionist";

const mocks = vi.hoisted(() => ({ voice: vi.fn() }));
vi.mock("@/lib/voice-client", () => ({ voice: mocks.voice }));

class TestAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(async () => {});
  pause = vi.fn();
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
describe("receptionist audio pipeline", () => {
  it("prepares a known booking question during playback and reuses it when requested", async () => {
    vi.stubGlobal("Audio", TestAudio);
    mocks.voice.mockResolvedValue({ wav: "fictional-audio" });
    const name = bookingPrompt("English");
    const phone = nextBookingVoicePrompt(name, "English")!;
    const birth = nextBookingVoicePrompt(phone, "English")!;
    const call: DemoCall = {
      ...startCall("voice-test", defaultReceptionSettings, "busy", 0),
      status: "ai",
      messages: [{ speaker: "AI", language: "English", text: name }],
    };
    const { result, rerender, unmount } = renderHook(
      ({ active }: { active: DemoCall }) => useReceptionAudio(active),
      { initialProps: { active: call } },
    );
    act(() => result.current.setCloudCode("fictional-test-code"));
    await waitFor(() => {
      expect(result.current.timing?.source).toBe("sarvam");
      expect(mocks.voice).toHaveBeenCalledTimes(2);
    });
    expect(mocks.voice.mock.calls.map((args) => args[2].text)).toEqual([name, phone]);

    rerender({
      active: {
        ...call,
        messages: [...call.messages, { speaker: "AI", language: "English", text: phone }],
      },
    });
    await waitFor(() => {
      expect(["cached", "prepared"]).toContain(result.current.timing?.source);
      expect(mocks.voice).toHaveBeenCalledTimes(3);
    });
    expect(mocks.voice.mock.calls.map((args) => args[2].text)).toEqual([name, phone, birth]);
    expect(result.current.timing!.ms).toBeGreaterThanOrEqual(0);
    unmount();
  });
});
