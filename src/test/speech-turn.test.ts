import { describe, expect, it } from "vitest";
import { advanceSpeechTurn, startSpeechTurn, signalLevel } from "../lib/speech-turn";
describe("hands-free voice turns", () => {
  it("does not send ambient silence or a single noise spike", () => {
    let state = startSpeechTurn(0);
    state = advanceSpeechTurn(state, 0.05, 80).next;
    expect(advanceSpeechTurn(state, 0, 8000).decision).toBe("idle");
  });
  it("sends after confirmed speech and a natural pause", () => {
    let state = startSpeechTurn(0);
    for (const time of [80, 160, 240, 320]) state = advanceSpeechTurn(state, 0.06, time).next;
    expect(advanceSpeechTurn(state, 0, 800).decision).toBe("listen");
    expect(advanceSpeechTurn(state, 0, 1280).decision).toBe("send");
  });
  it("limits long phrases to the existing 12 second maximum", () => {
    let state = startSpeechTurn(0);
    for (const time of [80, 160, 240]) state = advanceSpeechTurn(state, 0.03, time).next;
    expect(advanceSpeechTurn(state, 0.03, 12000).decision).toBe("send");
  });
  it("calculates microphone energy from waveform samples", () => {
    expect(signalLevel(new Float32Array([0, 0]))).toBe(0);
    expect(signalLevel(new Float32Array([0.5, -0.5]))).toBe(0.5);
  });
});
