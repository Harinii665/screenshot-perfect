import { skipReceptionModel } from "@/lib/reception-phrases";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Send, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReception } from "@/lib/receptionist-store";
import { hasContactLikeText, type ReceptionAssistant } from "@/lib/portal-ai";
import type { BookingTurnHandler } from "@/lib/portal-conversation";
import {
  classifyReceptionInput,
  inputLanguage,
  sampleConversation,
  submitReceptionInput,
  type Language,
} from "@/lib/receptionist";

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
const locales: Record<Language, string> = { English: "en-IN", Telugu: "te-IN", Hindi: "hi-IN" };
const examples: Record<Language, string[]> = {
  English: [
    "What are the clinic opening hours?",
    "I want to speak to a human",
    "Please call me back",
    "I want to book an appointment",
  ],
  Telugu: [
    "క్లినిక్ ఎప్పుడు తెరిచి ఉంటుంది?",
    "సిబ్బందితో మాట్లాడాలి",
    "నాకు తిరిగి కాల్ చేయండి",
    "నాకు అపాయింట్‌మెంట్ కావాలి",
  ],
  Hindi: [
    "क्लिनिक कब खुलता है?",
    "मुझे स्टाफ से बात करनी है",
    "मुझे वापस कॉल करें",
    "मुझे अपॉइंटमेंट बुक करना है",
  ],
};

export function ReceptionInput({
  callId,
  initialLanguage,
  allowedLanguages,
  bookingActive,
  onBookingTurn,
  assistant,
}: {
  callId: string;
  initialLanguage: Language;
  allowedLanguages: Language[];
  bookingActive?: boolean;
  onBookingTurn?: BookingTurnHandler;
  assistant?: ReceptionAssistant | undefined;
}) {
  const { update, audio } = useReception();
  const [language, setLanguage] = useState(initialLanguage);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const turn = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState("");
  const [availability, setAvailability] = useState<
    "checking" | "ready" | "insecure" | "unsupported"
  >("checking");
  const recognition = useRef<Recognition | null>(null);
  const timeout = useRef<number | undefined>(undefined);

  function cancel() {
    window.clearTimeout(timeout.current);
    const session = recognition.current;
    recognition.current = null;
    if (session) {
      session.onresult = session.onerror = session.onend = null;
      try {
        session.abort();
      } catch {
        /* already stopped */
      }
    }
  }
  useEffect(() => {
    const w = window as RecognitionWindow;
    setAvailability(
      !window.isSecureContext
        ? "insecure"
        : w.SpeechRecognition || w.webkitSpeechRecognition
          ? "ready"
          : "unsupported",
    );
    // Release the microphone on transfer, call end, or navigation.
    return () => {
      cancel();
      turn.current?.abort();
    };
  }, []);

  function listen() {
    if (processing || recognition.current || availability !== "ready") return;
    const w = window as RecognitionWindow;
    const Constructor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Constructor) return;
    audio.stopSpeech();
    setNotice("Listening for one phrase. Your recognised speech will be sent automatically.");
    setListening(true);
    try {
      const session = new Constructor();
      recognition.current = session;
      session.lang = locales[language];
      session.continuous = false;
      session.interimResults = false;
      session.onresult = (event) => {
        if (recognition.current !== session) return;
        const final = Array.from(event.results)
          .filter((r) => r.isFinal)
          .map((r) => r[0].transcript)
          .join(" ")
          .trim();
        if (final) {
          // Stop recognition before the reply can play, and ignore duplicate events.
          cancel();
          setListening(false);
          setNotice("Speech recognised and sent. Click Speak for your next request.");
          submit(final);
        }
      };
      session.onerror = (event) => {
        if (recognition.current !== session) return;
        setNotice(
          event.error === "not-allowed" || event.error === "service-not-allowed"
            ? "Microphone or recognition permission was denied. Check browser permissions or type instead."
            : "Speech recognition was unavailable or did not hear you. Try again or type instead.",
        );
        cancel();
        setListening(false);
      };
      session.onend = () => {
        if (recognition.current !== session) return;
        cancel();
        setListening(false);
        setNotice("Listening ended. Try again or type your request.");
      };
      session.start();
      timeout.current = window.setTimeout(() => {
        if (recognition.current !== session) return;
        cancel();
        setListening(false);
        setNotice("Listening timed out. Try again or type your request.");
      }, 20000);
    } catch {
      cancel();
      setListening(false);
      setNotice("Could not start speech recognition. Type your request instead.");
    }
  }

  function submit(text: string) {
    if (turn.current) return;
    const detected = inputLanguage(text, language);
    const intent = classifyReceptionInput(text, detected);
    const bookingTurn =
      !!onBookingTurn &&
      allowedLanguages.includes(detected) &&
      (bookingActive || intent === "booking");
    const useAssistant =
      !!assistant &&
      aiEnabled &&
      !bookingActive &&
      intent === "unknown" &&
      allowedLanguages.includes(detected) &&
      !/\p{Nd}/u.test(text) &&
      !hasContactLikeText(text) &&
      !skipReceptionModel(text);
    if (bookingTurn || useAssistant) {
      const task = new AbortController();
      turn.current = task;
      setProcessing(true);
      audio.stopSpeech();
      void (async () => {
        let inferred = intent;
        if (useAssistant && assistant) {
          try {
            const result = await assistant(text, detected);
            if (task.signal.aborted) return;
            if (result.ok) inferred = result.intent;
            else setNotice("AI understanding is unavailable. Using the standard receptionist.");
          } catch {
            if (task.signal.aborted) return;
            setNotice("AI understanding is unavailable. Using the standard receptionist.");
          }
        }
        if (task.signal.aborted) return;
        if (onBookingTurn && (bookingTurn || inferred === "booking")) {
          if (await onBookingTurn(text, detected, inferred, task.signal)) return;
        }
        if (!task.signal.aborted)
          update((call, now) =>
            call.id === callId ? submitReceptionInput(call, text, language, now, inferred) : call,
          );
      })()
        .catch(() => {
          if (!task.signal.aborted)
            setNotice("Request could not be processed. Ask staff for help.");
        })
        .finally(() => {
          if (!task.signal.aborted) {
            turn.current = null;
            setProcessing(false);
          }
        });
      return;
    }
    update((call, now) =>
      call.id === callId ? submitReceptionInput(call, text, language, now) : call,
    );
  }
  function send() {
    if (processing || listening || !draft.trim()) return;
    submit(draft);
    setDraft("");
    setNotice("");
  }
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">
        Browser speech recognition may send audio to your browser's speech service. Use fictional
        phrases only. Select your language, then click Speak for each turn. Recognised speech is
        sent automatically, including supported simulated staff and callback requests.
      </p>
      {assistant && !bookingActive && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={aiEnabled}
            disabled={processing || listening}
            onChange={(e) => setAiEnabled(e.target.checked)}
          />
          AI understanding of fictional administrative requests (unfamiliar phrases may be sent to
          Groq; do not enter real or identifying details).
        </label>
      )}
      <label className="block space-y-1 text-sm font-medium">
        Input language
        <select
          value={language}
          disabled={listening || processing}
          onChange={(event) => setLanguage(event.target.value as Language)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {allowedLanguages.map((lang) => (
            <option key={lang}>{lang}</option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={availability !== "ready" || processing}
          onClick={() => {
            if (listening) {
              cancel();
              setListening(false);
              setNotice("Microphone stopped.");
            } else listen();
          }}
        >
          {listening ? <MicOff /> : <Mic />}
          {listening ? "Stop microphone" : "Speak"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={listening || processing || !audio.enabled}
          onClick={audio.replay}
        >
          <Volume2 />
          Replay last response
        </Button>
        {audio.speaking && (
          <Button variant="outline" size="sm" onClick={audio.stopSpeech}>
            Stop reply
          </Button>
        )}
      </div>
      {availability === "insecure" && (
        <p className="text-xs text-muted-foreground">
          Open the app through localhost or HTTPS to use the microphone. You can still type here.
        </p>
      )}
      {availability === "unsupported" && (
        <p className="text-xs text-muted-foreground">
          This browser does not expose speech recognition. Try another browser or type here.
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      )}
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label className="block space-y-1 text-sm font-medium">
          Type a request instead
          <textarea
            value={draft}
            maxLength={300}
            rows={2}
            disabled={listening || processing}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Type a fictional request"
            className="w-full rounded-md border border-input bg-background p-2 text-sm"
          />
        </label>
        <Button type="submit" size="sm" disabled={listening || processing || !draft.trim()}>
          <Send />
          Send request
        </Button>
      </form>
      {!bookingActive && (
        <>
          <p className="text-xs text-muted-foreground">Try one of these supported demo phrases:</p>
          <div className="flex flex-wrap gap-2">
            {examples[language].map((phrase) => (
              <Button
                key={phrase}
                variant="outline"
                size="sm"
                className="h-auto whitespace-normal text-left"
                disabled={listening || processing}
                onClick={() => setDraft(phrase)}
              >
                {phrase}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 border-t pt-2">
            {allowedLanguages.map((lang) => (
              <Button
                key={lang}
                size="sm"
                variant="ghost"
                disabled={listening || processing}
                onClick={() => {
                  setLanguage(lang);
                  update((call) => (call.id === callId ? sampleConversation(call, lang) : call));
                }}
              >
                Sample {lang}
              </Button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
