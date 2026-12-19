/** Local, bounded silence detection for opt-in microphone turns. */
export const SPEECH_FRAME_MS = 80;
export const SILENCE_MS = 960;
export const INITIAL_WAIT_MS = 8000;
export const MAX_TURN_MS = 12000;
export interface SpeechTurn {
  started: number;
  voicedFrames: number;
  lastVoice: number;
  heard: boolean;
}
export function startSpeechTurn(now: number): SpeechTurn {
  return { started: now, voicedFrames: 0, lastVoice: now, heard: false };
}
export function advanceSpeechTurn(state: SpeechTurn, rms: number, now: number) {
  const voice = rms >= 0.015;
  const frames = voice ? state.voicedFrames + 1 : 0;
  const heard = state.heard || frames >= 3;
  const lastVoice = voice ? now : state.lastVoice;
  const next = { ...state, voicedFrames: frames, heard, lastVoice };
  const decision: "listen" | "idle" | "send" =
    heard && (now - lastVoice >= SILENCE_MS || now - state.started >= MAX_TURN_MS)
      ? "send"
      : !heard && now - state.started >= INITIAL_WAIT_MS
        ? "idle"
        : "listen";
  return { next, decision };
}
export function signalLevel(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / Math.max(1, samples.length));
}
