import { recognitionNotice } from "@/lib/voice-recording";
import { skipReceptionModel } from "@/lib/reception-phrases";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReception } from "@/lib/receptionist-store";
import {
  classifyReceptionInput,
  inputLanguage,
  submitReceptionInput,
  type Language,
} from "@/lib/receptionist";
import { hasContactLikeText } from "@/lib/portal-ai";
import type { BookingTurnHandler } from "@/lib/portal-conversation";
import { voice, locale } from "@/lib/voice-client";
import {
  advanceSpeechTurn,
  startSpeechTurn,
  signalLevel,
  SPEECH_FRAME_MS,
} from "@/lib/speech-turn";

export function CloudReception({
  language,
  languages,
  callId,
  privateOrg,
  autoVoice = false,
  onReady,
  bookingActive,
  onBookingTurn,
  allowAIUnderstanding = true,
  extendedSpeechTurn = false,
  canChooseNewPatient = false,
}: {
  language: Language;
  languages: Language[];
  callId: string;
  privateOrg?: string;
  autoVoice?: boolean;
  onReady?: () => void;
  bookingActive?: boolean;
  onBookingTurn?: BookingTurnHandler;
  allowAIUnderstanding?: boolean;
  extendedSpeechTurn?: boolean;
  canChooseNewPatient?: boolean;
}) {
  const { audio, update, active } = useReception();
  const [manual, setManual] = useState<Language | "Auto">("Auto");
  const auto = manual === "Auto" && languages.length > 1 && !!active?.settings.languageSwitch;
  const lang = manual === "Auto" ? language : manual;
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [timing, setTiming] = useState<{
    pauseMs?: number;
    recognitionMs?: number;
    processingMs: number;
  } | null>(null);
  const current = useRef<AbortController | null>(null);
  const interrupted = useRef<typeof audio.finishedMessage>(null);
  // A paused mic can discard recognition or classification, never an in-flight booking write.
  const pendingSpeech = useRef<AbortSignal | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const captureCleanup = useRef<(() => void) | null>(null);
  const recordRef = useRef<() => void>(() => {});
  const enabled = !!audio.cloudCode;
  const locked = busy || recording;
  useEffect(
    () => () => {
      current.current?.abort();
      captureCleanup.current?.();
    },
    [],
  );
  function begin() {
    current.current?.abort();
    const task = new AbortController();
    current.current = task;
    setBusy(true);
    setNotice("");
    audio.stopSpeech();
    return task.signal;
  }
  // One activation per private AI turn. Switching to browser mode remains sticky.
  const tried = useRef(false);
  const activateRef = useRef(activate);
  useEffect(() => {
    activateRef.current = activate;
  });
  useEffect(() => {
    if (!privateOrg || !autoVoice || tried.current || enabled) return;
    const timer = window.setTimeout(() => {
      tried.current = true;
      void activateRef.current(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [privateOrg, autoVoice, enabled]);
  async function activate(automatic = false) {
    const signal = begin();
    try {
      const credential = privateOrg ? "org:" + privateOrg : code;
      const data = await voice(credential, lang, { action: "check" }, signal);
      if (!data.ok) throw new Error();
      if (!signal.aborted) {
        audio.setCloudCode(credential);
        if (automatic && !document.hidden) setHandsFree(true);
        setCode("");
      }
    } catch (e) {
      if (!signal.aborted)
        setNotice(
          e instanceof Error && e.message === "403"
            ? privateOrg
              ? "Sign in again with an active reception account."
              : "Check the demo code."
            : "AI mode unavailable. Check deployment settings or use the browser demo.",
        );
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        onReady?.();
      }
    }
  }
  async function send(input: string | Blob, pauseMs?: number) {
    const signal = begin();
    setTiming(null);
    if (typeof input !== "string") pendingSpeech.current = signal;
    const started = performance.now();
    let recognizedAt = started;
    const recordTiming = () => {
      if (!signal.aborted)
        setTiming({
          ...(pauseMs === undefined ? {} : { pauseMs }),
          ...(typeof input === "string" ? {} : { recognitionMs: recognizedAt - started }),
          processingMs: performance.now() - recognizedAt,
        });
    };
    let stage: "recognition" | "understanding" =
      typeof input === "string" ? "understanding" : "recognition";
    setNotice(
      stage === "recognition"
        ? `Recognizing ${auto ? "multilingual" : lang} speech…`
        : "Understanding request…",
    );
    try {
      const response =
        typeof input === "string"
          ? { text: input.trim(), locale: undefined }
          : await voice(audio.cloudCode, lang, input, signal, auto);
      const request = response.text;
      const spoken =
        auto && response.locale ? languages.find((l) => locale[l] === response.locale) : undefined;
      if (!request || signal.aborted) throw new Error();
      recognizedAt = performance.now();
      setText(request);
      stage = "understanding";
      setNotice("Understanding request…");
      const detected = inputLanguage(request, spoken ?? lang);
      const exact = classifyReceptionInput(request, detected);
      if (onBookingTurn && languages.includes(detected) && (bookingActive || exact === "booking")) {
        pendingSpeech.current = null;
        if (await onBookingTurn(request, detected, exact, signal)) {
          recordTiming();
          setText("");
          setNotice("");
          return;
        }
      }
      // An exact administrative phrase already has a safe deterministic answer.
      // Only ask the model about other phrasings, in an enabled language.
      const intent = !languages.includes(detected)
        ? "unknown"
        : exact !== "unknown"
          ? exact
          : !allowAIUnderstanding ||
              bookingActive ||
              /\p{Nd}/u.test(request) ||
              hasContactLikeText(request) ||
              skipReceptionModel(request)
            ? "unknown"
            : (
                await voice(
                  audio.cloudCode,
                  detected,
                  { action: "understand", text: request },
                  signal,
                )
              ).intent;
      if (signal.aborted) return;
      if (!intent) throw new Error();
      pendingSpeech.current = null;
      if (
        exact !== "booking" &&
        intent === "booking" &&
        onBookingTurn &&
        (await onBookingTurn(request, detected, intent, signal))
      ) {
        recordTiming();
        setText("");
        setNotice("");
        return;
      }
      update((call, now) =>
        call.id === callId ? submitReceptionInput(call, request, detected, now, intent) : call,
      );
      recordTiming();
      setText("");
      setNotice("");
    } catch (err) {
      if (!signal.aborted) {
        setHandsFree(false);
        setNotice(
          stage === "recognition"
            ? recognitionNotice(err)
            : "The request could not be processed. Your text is still in the text box; try sending it again.",
        );
      }
    } finally {
      if (pendingSpeech.current === signal) pendingSpeech.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }
  function pauseListening() {
    setHandsFree(false);
    if (pendingSpeech.current && pendingSpeech.current === current.current?.signal) {
      current.current.abort();
      pendingSpeech.current = null;
      setBusy(false);
      setText("");
    }
    if (captureCleanup.current) {
      current.current?.abort();
      captureCleanup.current();
      captureCleanup.current = null;
      setRecording(false);
      setBusy(false);
    }
    setNotice("Microphone paused.");
  }

  async function record() {
    if (captureCleanup.current) return;
    const signal = begin();
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let rec: MediaRecorder | undefined;
    let timer: number | undefined;
    let stopReason: "send" | "idle" | "error" = "send";
    const release = () => {
      window.clearInterval(timer);
      if (rec) {
        rec.onstop = null;
        rec.ondataavailable = null;
        rec.onerror = null;
        if (rec.state !== "inactive") rec.stop();
      }
      stream?.getTracks().forEach((t) => t.stop());
      if (context && context.state !== "closed") void context.close().catch(() => {});
      if (recorder.current === rec) recorder.current = null;
    };
    captureCleanup.current = release;
    try {
      const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((x) =>
        MediaRecorder.isTypeSupported(x),
      );
      if (!mime) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (signal.aborted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      context = new AudioContext();
      // A blocked audio context must not leave the microphone open indefinitely.
      let resumeTimer: number | undefined;
      try {
        await Promise.race([
          context.resume(),
          new Promise<never>((_, reject) => {
            resumeTimer = window.setTimeout(() => reject(new Error("Audio blocked")), 2500);
          }),
        ]);
      } finally {
        window.clearTimeout(resumeTimer);
      }
      if (signal.aborted) {
        release();
        return;
      }
      const analyser = context.createAnalyser();
      analyser.fftSize = !auto && lang === "English" ? 1024 : 4096;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48000 });
      recorder.current = rec;
      const parts: Blob[] = [];
      let turn = startSpeechTurn(performance.now(), lang, extendedSpeechTurn, auto);
      rec.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      rec.onerror = () => {
        stopReason = "error";
        if (rec && rec.state !== "inactive") rec.stop();
      };
      rec.onstop = () => {
        release();
        if (signal.aborted) return;
        captureCleanup.current = null;
        setRecording(false);
        if (stopReason === "send" && parts.length) {
          void send(
            new Blob(parts, { type: mime }),
            Math.max(0, performance.now() - turn.lastVoice),
          );
        } else {
          setHandsFree(false);
          setNotice(
            stopReason === "idle"
              ? "No speech heard. Click Start listening to continue."
              : "No audio captured. Try again or type your request.",
          );
        }
      };
      rec.start();
      setRecording(true);
      turn = startSpeechTurn(performance.now(), lang, extendedSpeechTurn, auto);
      timer = window.setInterval(() => {
        if (!rec || rec.state !== "recording") return;
        analyser.getFloatTimeDomainData(samples);
        const step = advanceSpeechTurn(turn, signalLevel(samples), performance.now());
        turn = step.next;
        if (step.decision !== "listen") {
          stopReason = step.decision;
          rec.stop();
        }
      }, SPEECH_FRAME_MS);
    } catch {
      release();
      if (!signal.aborted) {
        captureCleanup.current = null;
        setHandsFree(false);
        setNotice("Check your microphone permission or type a request instead.");
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    recordRef.current = () => void record();
  });
  const pauseRef = useRef(() => {});
  useEffect(() => {
    pauseRef.current = pauseListening;
  });
  useEffect(() => {
    if (!handsFree) return;
    const onVisibility = () => {
      if (document.hidden) pauseRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [handsFree]);
  useEffect(() => {
    // Sound may be re-enabled while listening; discard that turn rather
    // than transcribing the receptionist’s own reply.
    if (recording && audio.speaking) pauseRef.current();
  }, [recording, audio.speaking]);
  const latest = active?.messages.at(-1);
  useEffect(() => {
    if (!enabled || !handsFree || busy || recording || audio.speaking || document.hidden) return;
    // Never capture the receptionist's own voice. Wait for the newest reply
    // to finish (or for the user to mute playback) before the next turn.
    if (
      audio.enabled &&
      latest?.speaker === "AI" &&
      latest !== audio.finishedMessage &&
      latest !== interrupted.current
    )
      return;
    const timer = window.setTimeout(() => recordRef.current(), 240);
    return () => window.clearTimeout(timer);
  }, [
    enabled,
    handsFree,
    busy,
    recording,
    audio.speaking,
    audio.enabled,
    audio.finishedMessage,
    latest,
  ]);
  return (
    <div className="space-y-3 rounded-lg border bg-accent/30 p-3">
      <p className="font-semibold">{enabled ? "AI voice active" : "Try AI voice"}</p>
      <p className="text-xs text-muted-foreground">
        Fictional requests only. Sarvam processes audio and reads replies. Sevanya handles common
        requests directly and may use Groq for other phrasings. No medical advice.
      </p>
      {!enabled ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void activate();
          }}
        >
          {!privateOrg && (
            <input
              className="min-w-0 flex-1 rounded border bg-background p-2"
              type="password"
              autoComplete="off"
              aria-label="Demo access code"
              placeholder="Demo access code"
              value={code}
              onChange={(e) => setCode(e.target.value.trim())}
            />
          )}
          <Button size="sm" disabled={busy || (!code && !privateOrg)}>
            Enable AI voice
          </Button>
        </form>
      ) : (
        <>
          <select
            className="rounded border bg-background p-2"
            aria-label="AI language"
            value={auto ? "Auto" : lang}
            disabled={locked || handsFree}
            onChange={(e) => setManual(e.target.value as Language | "Auto")}
          >
            {languages.length > 1 && active?.settings.languageSwitch && (
              <option value="Auto">Auto-detect</option>
            )}
            {languages.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            {canChooseNewPatient && (
              <Button
                size="sm"
                variant="outline"
                disabled={locked || handsFree}
                onClick={() => void send("new patient")}
              >
                Register new patient
              </Button>
            )}
            <Button
              size="sm"
              variant={handsFree ? "outline" : "default"}
              onClick={() => {
                if (handsFree) pauseListening();
                else {
                  audio.unlock();
                  setHandsFree(true);
                  setNotice("Listening will start after the reply finishes.");
                }
              }}
            >
              {handsFree ? "Pause microphone" : "Start listening"}
            </Button>
            {audio.speaking && latest?.speaker === "AI" && (
              <Button
                size="sm"
                variant="outline"
                disabled={locked}
                onClick={() => {
                  interrupted.current = latest;
                  audio.stopSpeech();
                  setNotice(
                    handsFree
                      ? "Reply stopped. Listening will resume."
                      : "Reply stopped. Type or start listening.",
                  );
                }}
              >
                Stop reply
              </Button>
            )}
            {recording && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (recorder.current?.state === "recording") recorder.current.stop();
                }}
              >
                Send now
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={locked || handsFree || !audio.enabled}
              onClick={audio.replay}
            >
              Replay
            </Button>
          </div>
          <p className="text-xs">
            Auto-detect checks each spoken turn when enabled. Pause to choose a language manually.
            Use Start listening if paused. Pause briefly after speaking to send your request. The
            microphone resumes after the reply. Pause microphone at any time.
          </p>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!locked && !handsFree && text.trim()) void send(text);
            }}
          >
            <textarea
              aria-label="Fictional request"
              placeholder="Or type a request"
              className="w-full rounded border bg-background p-2"
              disabled={locked || handsFree}
              maxLength={300}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button size="sm" disabled={locked || handsFree || !text.trim()}>
              Send request
            </Button>
          </form>
          {(timing || audio.timing) && (
            <details className="rounded border bg-background p-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium">Response timing</summary>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-1">
                {timing?.pauseMs !== undefined && (
                  <>
                    <dt>Recording finish wait</dt>
                    <dd>{(timing.pauseMs / 1000).toFixed(2)} s</dd>
                  </>
                )}
                {timing?.recognitionMs !== undefined && (
                  <>
                    <dt>Speech recognition</dt>
                    <dd>{(timing.recognitionMs / 1000).toFixed(2)} s</dd>
                  </>
                )}
                {timing && (
                  <>
                    <dt>Request processing</dt>
                    <dd>{(timing.processingMs / 1000).toFixed(2)} s</dd>
                  </>
                )}
                {audio.timing && (
                  <>
                    <dt>
                      Audio start (
                      {audio.timing.source === "cached" || audio.timing.source === "prepared"
                        ? "reused audio"
                        : audio.timing.source === "browser"
                          ? "browser"
                          : "Sarvam"}
                      )
                    </dt>
                    <dd>{(audio.timing.ms / 1000).toFixed(2)} s</dd>
                  </>
                )}
              </dl>
              <p className="mt-2">
                Latest request and latest audio playback, measured locally. No conversation details
                are stored with these measurements.
              </p>
            </details>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            onClick={() => {
              pauseListening();
              audio.setCloudCode("");
              setTiming(null);
              setNotice("");
              setText("");
            }}
          >
            Use browser demo
          </Button>
        </>
      )}
      <p role="status" className="text-sm">
        {recording
          ? "Listening… speak, then pause."
          : busy
            ? notice || "Processing request…"
            : handsFree && audio.speaking
              ? "Receptionist speaking…"
              : notice}
      </p>
    </div>
  );
}
