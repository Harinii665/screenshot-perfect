// Convert only the recorded turn. Never resubmit a failed request automatically.
export async function prepareRecording(clip: Blob): Promise<Blob> {
  if (!clip.size || clip.size > 900000 || typeof OfflineAudioContext === "undefined") return clip;
  try {
    const decoder = new OfflineAudioContext(1, 1, 16000);
    const audio = await decoder.decodeAudioData(await clip.arrayBuffer());
    const n = audio.length;
    if (audio.sampleRate !== 16000 || !n || !audio.numberOfChannels || 44 + n * 2 > 900000)
      return clip;
    const buffer = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buffer);
    function label(offset: number, s: string) {
      for (let i = 0; i < s.length; i++) v.setUint8(offset + i, s.charCodeAt(i));
    }
    label(0, "RIFF");
    v.setUint32(4, 36 + n * 2, true);
    label(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true);
    v.setUint32(28, 32000, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    label(36, "data");
    v.setUint32(40, n * 2, true);
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) =>
      audio.getChannelData(i),
    );
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (const c of channels) x += c[i] ?? 0;
      v.setInt16(
        44 + 2 * i,
        Math.round(Math.min(1, Math.max(-1, x / channels.length)) * 32767),
        true,
      );
    }
    return new Blob([buffer], { type: "audio/wav" });
  } catch {
    return clip;
  }
}
export function recognitionNotice(reason: unknown) {
  const code = reason instanceof Error ? reason.message : "";
  const advice: Record<string, string> = {
    "403": "Sign in again as reception.",
    "413": "The recording was too large. Try a shorter phrase.",
    "429": "Too many requests. Wait one minute.",
    "503": "Check the server's voice configuration.",
    stt_access: "Sarvam rejected access. Check the server key and speech permissions.",
    stt_billing: "Check Sarvam account credits and billing.",
    stt_limit: "Sarvam rate limit reached. Wait and retry.",
    stt_audio: "Sarvam could not read the recording. Check the microphone and retry.",
    stt_model: "Sarvam rejected the model or language settings.",
    stt_input: "Sarvam rejected the transcription request.",
    stt_provider: "The speech provider is unavailable. Try again later.",
    stt_timeout: "Speech recognition timed out.",
    stt_network: "Could not reach the speech provider.",
    stt_empty: "No words were transcribed. Check the microphone input and retry.",
    stt_long: "The transcript was too long. Try a shorter phrase.",
    stt_response: "The speech provider returned an unexpected response.",
  };
  const known = Object.hasOwn(advice, code);
  return (
    (known
      ? advice[code] + " (" + code + ")"
      : "Speech request failed. Check the network status.") +
    " You can type your request or select Use browser demo."
  );
}
