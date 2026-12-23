/** Local, bounded silence detection for opt-in microphone turns. */
export const SPEECH_FRAME_MS = 80;
export const SILENCE_MS = 800;
export const INDIC_SILENCE_MS = 1360;
export const INITIAL_WAIT_MS = 8000;
export const INDIC_INITIAL_WAIT_MS = 10000;
export const MAX_TURN_MS = 12000;
export interface SpeechTurn {
  started: number;
  voicedFrames: number;
  lastVoice: number;
  heard: boolean;
  indic: boolean;
  extended: boolean;
}
export function startSpeechTurn(
  now: number,
  language: "English" | "Telugu" | "Hindi" = "English",
  extended = false,
  multilingual = false,
): SpeechTurn {
  return {
    started: now,
    voicedFrames: 0,
    lastVoice: now,
    heard: false,
    indic: multilingual || language !== "English",
    extended,
  };
}
export function advanceSpeechTurn(state: SpeechTurn, rms: number, now: number) {
  // A lower continuation threshold keeps quiet syllables and breath pauses intact.
  const voice = rms >= (state.indic ? (state.heard ? 0.005 : 0.009) : state.heard ? 0.009 : 0.015);
  const frames = voice ? state.voicedFrames + 1 : 0;
  const heard = state.heard || frames >= 3;
  const lastVoice = voice ? now : state.lastVoice;
  const next = { ...state, voicedFrames: frames, heard, lastVoice };
  const decision: "listen" | "idle" | "send" =
    heard &&
    (now - lastVoice >= (state.extended ? 2000 : state.indic ? INDIC_SILENCE_MS : SILENCE_MS) ||
      now - state.started >= (state.extended ? 20000 : MAX_TURN_MS))
      ? "send"
      : !heard &&
          now - state.started >=
            (state.extended ? 12000 : state.indic ? INDIC_INITIAL_WAIT_MS : INITIAL_WAIT_MS)
        ? "idle"
        : "listen";
  return { next, decision };
}
export function signalLevel(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / Math.max(1, samples.length));
}
