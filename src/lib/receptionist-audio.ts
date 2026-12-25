import { useCallback, useEffect, useRef, useState } from "react";
import { voice as cloudVoice } from "./voice-client";
import type { DemoCall, Language } from "./receptionist";
import { nextBookingVoicePrompt } from "./portal-conversation";
import { VoicePromptCache, type AudioSource } from "./voice-prompt-cache";

const locales: Record<Language, string> = {
  English: "en-IN",
  Telugu: "te-IN",
  Hindi: "hi-IN",
};

export interface ReceptionAudio {
  cloudCode: string;
  setCloudCode: (code: string) => void;
  speaking: boolean;
  timing?: { ms: number; source: AudioSource } | null;
  finishedMessage: DemoCall["messages"][number] | null;
  enabled: boolean;
  notice: string;
  setEnabled: (enabled: boolean) => void;
  unlock: () => void;
  replay: () => void;
  stopSpeech: () => void;
}

/** Original low-volume tones and browser TTS. Cloud audio is opt-in for a single call. */
export function useReceptionAudio(
  active: DemoCall | undefined,
  holdGreeting = false,
): ReceptionAudio {
  const [cloudCode, setCloudCode] = useState("");
  const cloudAudio = useRef<HTMLAudioElement | null>(null);
  const voiceCache = useRef(new VoicePromptCache());
  const [timing, setTiming] = useState<NonNullable<ReceptionAudio["timing"]> | null>(null);
  useEffect(() => {
    voiceCache.current.clear();
    setTiming(null);
    return () => voiceCache.current.clear();
  }, [cloudCode, active?.id]);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    if (active?.status !== "ai") setCloudCode("");
  }, [active?.status]);
  const [speaking, setSpeaking] = useState(false);
  const [finishedMessage, setFinishedMessage] = useState<DemoCall["messages"][number] | null>(null);
  const [enabled, setEnabledState] = useState(true);
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const speechGeneration = useRef(0);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const stopSpeech = useCallback(() => {
    speechGeneration.current += 1;
    setNotice((prior) => (prior === "Preparing voice response…" ? "" : prior));
    setSpeaking(false);
    pending.current?.abort();
    cloudAudio.current?.pause();
    cloudAudio.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window)
      window.speechSynthesis.cancel();
    utteranceRef.current = null;
  }, []);
  const unlock = useCallback(() => {
    if (!enabled) return;
    try {
      if (!ctxRef.current) ctxRef.current = new AudioContext();
      const ctx = ctxRef.current;
      void ctx
        .resume()
        .then(() => {
          setReady(ctx.state === "running");
          if (ctx.state !== "running") setNotice("Audio is blocked. Try enabling sound again.");
        })
        .catch(() => setNotice("Audio is blocked. Try enabling sound again."));
    } catch {
      setNotice("Ringtone audio is unavailable in this browser. Text still works.");
    }
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
  }, [enabled]);
  const setEnabled = (next: boolean) => {
    setEnabledState(next);
    setNotice("");
    if (!next) {
      stopSpeech();
      voiceCache.current.clear();
      setReady(false);
      if (ctxRef.current) void ctxRef.current.suspend().catch(() => undefined);
    } else {
      // Resume in the actual click handler, not later in an effect.
      try {
        if (!ctxRef.current) ctxRef.current = new AudioContext();
        const ctx = ctxRef.current;
        void ctx
          .resume()
          .then(() => setReady(ctx.state === "running"))
          .catch(() => setNotice("Unable to enable audio."));
      } catch {
        setNotice("Ringtone audio is unavailable in this browser.");
      }
    }
  };

  const status = active?.status;
  const callId = active?.id;
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!enabled || !ready || !ctx || (status !== "ringing" && status !== "transfer")) return;
    const nodes = new Set<OscillatorNode>();
    const tone = (start: number, frequency: number, duration: number) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.065, start + 0.025);
      gain.gain.setValueAtTime(0.065, start + duration - 0.04);
      gain.gain.linearRampToValueAtTime(0, start + duration);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      nodes.add(oscillator);
      oscillator.onended = () => {
        nodes.delete(oscillator);
        oscillator.disconnect();
        gain.disconnect();
      };
      oscillator.start(start);
      oscillator.stop(start + duration);
    };
    const play = () => {
      if (ctx.state !== "running") return;
      const time = ctx.currentTime + 0.02;
      if (status === "ringing") {
        tone(time, 440, 0.35);
        tone(time + 0.45, 440, 0.35);
      } else {
        // A gentle two-note hold signal, not a recorded song.
        tone(time, 523.25, 0.25);
        tone(time + 0.32, 659.25, 0.25);
      }
    };
    play();
    const timer = window.setInterval(play, status === "ringing" ? 2500 : 4000);
    return () => {
      window.clearInterval(timer);
      nodes.forEach((node) => {
        try {
          node.stop();
        } catch {
          /* already ended */
        }
      });
    };
  }, [enabled, ready, status, callId]);

  const speak = useCallback(
    async (message: DemoCall["messages"][number]) => {
      stopSpeech();
      setNotice("");
      setSpeaking(true);
      setTiming(null);
      const started = performance.now();
      const generation = speechGeneration.current;
      const complete = () => {
        if (generation !== speechGeneration.current) return;
        setSpeaking(false);
        setFinishedMessage(message);
      };
      if (cloudCode) {
        const task = new AbortController();
        pending.current = task;
        try {
          const load = async (language: Language, text: string, signal: AbortSignal) => {
            const wav = (await cloudVoice(cloudCode, language, { action: "speak", text }, signal))
              .wav;
            if (!wav) throw new Error("Voice unavailable");
            return wav;
          };
          setNotice("Preparing voice response…");
          const { wav, source } = await voiceCache.current.get(
            message.language,
            message.text,
            load,
            task.signal,
          );
          if (task.signal.aborted || generation !== speechGeneration.current) return;
          setNotice("");
          const player = new Audio("data:audio/wav;base64," + wav);
          cloudAudio.current = player;
          player.onended = complete;
          player.onerror = () => {
            if (generation !== speechGeneration.current) return;
            setNotice("Voice playback failed. Read the reply or replay it.");
            complete();
          };
          await player.play();
          if (task.signal.aborted || generation !== speechGeneration.current) return;
          setTiming({ ms: performance.now() - started, source });
          // While this reply is playing, prepare only a known static next question.
          // No caller data, booking actions or dynamic confirmations are sent speculatively.
          const next = nextBookingVoicePrompt(message.text, message.language);
          if (next) voiceCache.current.prepare(message.language, next, load);
          return;
        } catch {
          if (task.signal.aborted) return;
          setNotice(
            "Cloud playback unavailable. Trying the browser voice. You can also read the reply.",
          );
        }
      }
      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        setNotice("Speech playback is not supported in this browser.");
        complete();
        return;
      }
      const locale = locales[message.language];
      const voices = window.speechSynthesis.getVoices();
      const voice =
        voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ??
        voices.find((v) => v.lang.toLowerCase().split("-")[0] === locale.split("-")[0]);
      if (!voice && message.language !== "English") {
        setNotice(
          `No ${message.language} voice is available. Install or enable a matching system/browser voice, then replay.`,
        );
        complete();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(message.text);
      utterance.lang = locale;
      if (voice) utterance.voice = voice;
      utterance.rate = 0.95;
      utterance.volume = 0.85;
      utterance.onstart = () => {
        if (generation === speechGeneration.current)
          setTiming({ ms: performance.now() - started, source: "browser" });
      };
      utterance.onerror = () => {
        if (generation === speechGeneration.current)
          setNotice(
            `${message.language} speech could not play. Check sound permissions or replay.`,
          );
        complete();
      };
      utterance.onend = () => {
        if (generation === speechGeneration.current) utteranceRef.current = null;
        complete();
      };
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    },
    [stopSpeech, cloudCode],
  );

  const latestMessage = active?.messages.at(-1);
  useEffect(() => {
    if (!holdGreeting && enabled && status === "ai" && latestMessage?.speaker === "AI")
      speak(latestMessage);
    else stopSpeech();
    return stopSpeech;
  }, [enabled, status, callId, latestMessage, speak, stopSpeech, holdGreeting]);

  useEffect(
    () => () => {
      stopSpeech();
      if (ctxRef.current) void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    },
    [stopSpeech],
  );

  const replay = () => {
    if (!enabled || status !== "ai" || latestMessage?.speaker !== "AI") return;
    unlock();
    speak(latestMessage);
  };
  return {
    cloudCode,
    setCloudCode,
    speaking,
    timing,
    finishedMessage,
    enabled,
    notice,
    setEnabled,
    unlock,
    replay,
    stopSpeech,
  };
}
