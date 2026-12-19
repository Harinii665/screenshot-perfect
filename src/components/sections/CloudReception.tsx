import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReception } from "@/lib/receptionist-store";
import { classifyReceptionInput, inputLanguage, submitReceptionInput, type Language } from "@/lib/receptionist";
import { voice } from "@/lib/voice-client";

export function CloudReception({
  language,
  languages,
  callId,
}: {
  language: Language;
  languages: Language[];
  callId: string;
}) {
  const { audio, update } = useReception();
  const [lang, setLang] = useState(language);
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const current = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const enabled = !!audio.cloudCode;
  const locked = busy || recording;
  useEffect(
    () => () => {
      current.current?.abort();
      clearTimeout(timer.current);
      const rec = recorder.current;
      if (rec) {
        rec.onstop = null;
        rec.stream.getTracks().forEach((t) => t.stop());
      }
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
  async function activate() {
    const signal = begin();
    try {
      const data = await voice(code, lang, { action: "check" }, signal);
      if (!data.ok) throw new Error();
      if (!signal.aborted) {
        audio.setCloudCode(code);
        setCode("");
      }
    } catch (e) {
      if (!signal.aborted)
        setNotice(
          e instanceof Error && e.message === "403"
            ? "Check the demo code."
            : "AI mode unavailable. Check deployment settings or use the browser demo.",
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  async function send(input: string | Blob) {
    const signal = begin();
    try {
      const request =
        typeof input === "string"
          ? input.trim()
          : (await voice(audio.cloudCode, lang, input, signal)).text;
      if (!request || signal.aborted) throw new Error();
      setText(request);
      const detected = inputLanguage(request, lang);
      const exact = classifyReceptionInput(request, detected);
      // An exact administrative phrase already has a safe deterministic answer.
      // Only ask the model about other phrasings, in an enabled language.
      const intent = !languages.includes(detected) ? "unknown" :
        exact !== "unknown" ? exact :
        (await voice(audio.cloudCode, detected, { action: "understand", text: request }, signal)).intent;
      if (signal.aborted) return;
      if (!intent) throw new Error();
      update((call, now) =>
        call.id === callId ? submitReceptionInput(call, request, lang, now, intent) : call,
      );
      setText("");
    } catch {
      if (!signal.aborted)
        setNotice(
          "Couldn’t process the request. Try typing, check provider credits or switch to the browser demo.",
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  async function record() {
    if (recording) {
      if (recorder.current?.state === "recording") recorder.current.stop();
      return;
    }
    const signal = begin();
    let stream: MediaStream | undefined;
    try {
      const mime = ["audio/webm", "audio/mp4", "audio/ogg"].find((x) =>
        MediaRecorder.isTypeSupported(x),
      );
      if (!mime) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48000 });
      recorder.current = rec;
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onerror = () => {
        if (signal.aborted) return;
        parts.length = 0;
        rec.ondataavailable = null;
      };
      rec.onstop = () => {
        clearTimeout(timer.current);
        rec.stream.getTracks().forEach((t) => t.stop());
        if (signal.aborted) return;
        recorder.current = null;
        setRecording(false);
        const clip = new Blob(parts, { type: mime });
        if (clip.size) void send(clip);
        else setNotice("No audio captured. Please type instead.");
      };
      rec.start();
      setRecording(true);
      timer.current = window.setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 12000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (!signal.aborted) setNotice("Check microphone permissions or type your request.");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="space-y-3 rounded-lg border bg-accent/30 p-3">
      <p className="font-semibold">{enabled ? "AI voice active" : "Try AI voice"}</p>
      <p className="text-xs text-muted-foreground">
        Fictional requests only. Sarvam processes audio and reads replies. Sevanya handles common requests directly and uses Groq for other phrasings. No medical advice.
      </p>
      {!enabled ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void activate();
          }}
        >
          <input
            className="min-w-0 flex-1 rounded border bg-background p-2"
            type="password"
            autoComplete="off"
            aria-label="Demo access code"
            placeholder="Demo access code"
            value={code}
            onChange={(e) => setCode(e.target.value.trim())}
          />
          <Button size="sm" disabled={busy || !code}>
            Enable AI voice
          </Button>
        </form>
      ) : (
        <>
          <select
            className="rounded border bg-background p-2"
            aria-label="AI language"
            value={lang}
            disabled={locked}
            onChange={(e) => setLang(e.target.value as Language)}
          >
            {languages.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void record()}>
              {recording ? "Stop and send" : "Speak"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={locked || !audio.enabled}
              onClick={audio.replay}
            >
              Replay
            </Button>
          </div>
          <p className="text-xs">
            Tap Speak, then Stop and send. Recording sends automatically after 12 seconds.
          </p>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!locked && text.trim()) void send(text);
            }}
          >
            <textarea
              aria-label="Fictional request"
              placeholder="Or type a request"
              className="w-full rounded border bg-background p-2"
              disabled={locked}
              maxLength={300}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button size="sm" disabled={locked || !text.trim()}>
              Send request
            </Button>
          </form>
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            onClick={() => {
              audio.setCloudCode("");
              setNotice("");
              setText("");
            }}
          >
            Use browser demo
          </Button>
        </>
      )}
      <p role="status" className="text-sm">
        {busy ? "Working…" : recording ? "Recording…" : notice}
      </p>
    </div>
  );
}
