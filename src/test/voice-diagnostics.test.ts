// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { voiceRequest } from "../lib/voice.server";
import { prepareRecording, recognitionNotice } from "../lib/voice-recording";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it.each([
  [403, "stt_access"],
  [402, "stt_billing"],
  [429, "stt_limit"],
  [400, "stt_audio"],
  [503, "stt_provider"],
  [200, "stt_empty"],
] as const)("categorises %s without disclosing response bodies", async (status, code) => {
  const key = "fictional-test-code-123";
  vi.stubEnv("SARVAM_API_KEY", "test");
  vi.stubEnv("SEVANYA_DEMO_CODE", key);
  const mock = vi
    .fn()
    .mockResolvedValue(
      Response.json({ error: { message: "file private-data" }, transcript: " " }, { status }),
    );
  vi.stubGlobal("fetch", mock);
  const r = await voiceRequest(
    new Request("https://example.org", {
      method: "POST",
      headers: { "x-demo-code": key, "content-type": "audio/wav", "x-language": "en-IN" },
      body: "fixture",
    }),
  );
  expect(await r.json()).toEqual({ code });
  expect(recognitionNotice(Error(code))).toContain(code);
  expect(mock).toHaveBeenCalledOnce();
});
it("encodes decoded samples as mono PCM and preserves the original on decoder failure", async () => {
  const clip = new Blob(["fixture"]);
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      async decodeAudioData() {
        return {
          length: 2,
          sampleRate: 16000,
          numberOfChannels: 1,
          getChannelData: () => new Float32Array([0, 1]),
        };
      }
    },
  );
  const b = await prepareRecording(clip);
  expect(b.type).toBe("audio/wav");
  const v = new DataView(await b.arrayBuffer());
  expect(v.getUint32(24, true)).toBe(16000);
  expect(v.getInt16(46, true)).toBe(32767);
  vi.stubGlobal("OfflineAudioContext", undefined);
  expect(await prepareRecording(clip)).toBe(clip);
});
