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
    expect(advanceSpeechTurn(state, 0, 1119).decision).toBe("listen");
    expect(advanceSpeechTurn(state, 0, 1120).decision).toBe("send");
  });
  it.each(["Hindi", "Telugu"] as const)(
    "keeps quiet trailing syllables and a brief mid-sentence pause in %s",
    (language) => {
      let state = startSpeechTurn(0, language);
      for (const time of [80, 160, 240]) state = advanceSpeechTurn(state, 0.011, time).next;
      expect(advanceSpeechTurn(state, 0, 1200).decision).toBe("listen");
      state = advanceSpeechTurn(state, 0.007, 1320).next;
      expect(advanceSpeechTurn(state, 0, 2500).decision).toBe("listen");
      expect(advanceSpeechTurn(state, 0, 2680).decision).toBe("send");
    },
  );
  it("allows extra initial speaking time for Telugu and Hindi without sending silence", () => {
    const turn = startSpeechTurn(0, "Telugu");
    expect(advanceSpeechTurn(turn, 0, 8000).decision).toBe("listen");
    expect(advanceSpeechTurn(turn, 0, 10000).decision).toBe("idle");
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

it("keeps digit groups in the same bounded recording despite longer pauses", () => {
  let state = startSpeechTurn(0, "English", true);
  for (const time of [80, 160, 240]) state = advanceSpeechTurn(state, 0.05, time).next;
  expect(advanceSpeechTurn(state, 0, 1600).decision).toBe("listen");
  state = advanceSpeechTurn(state, 0.012, 1920).next;
  expect(advanceSpeechTurn(state, 0, 3500).decision).toBe("listen");
  expect(advanceSpeechTurn(state, 0, 4000).decision).toBe("send");
  expect(advanceSpeechTurn(state, 0.05, 20000).decision).toBe("send");
});

it("allows a one-second pause when the next spoken language is unknown", () => {
  let state = startSpeechTurn(0, "English", false, true);
  for (const t of [80, 160, 240]) state = advanceSpeechTurn(state, 0.04, t).next;
  expect(advanceSpeechTurn(state, 0, 1240).decision).toBe("listen");
  expect(advanceSpeechTurn(state, 0, 1600).decision).toBe("send");
});
