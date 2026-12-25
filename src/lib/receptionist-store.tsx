import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  defaultReceptionSettings,
  tickCall,
  startCall,
  terminal,
  HISTORY_KEY,
  HISTORY_LIMIT,
  encodeReceptionHistory,
  decodeReceptionHistory,
  nextReceptionCallId,
  type DemoCall,
  type ReceptionSettings,
  type Scenario,
} from "./receptionist";

import { useReceptionAudio, type ReceptionAudio } from "./receptionist-audio";

interface ReceptionStore {
  audio: ReceptionAudio;
  settings: ReceptionSettings;
  setSettings: (settings: ReceptionSettings) => void;
  calls: DemoCall[];
  active: DemoCall | undefined;
  now: number;
  historyReady: boolean;
  historyNotice: string;
  clearHistory: () => void;
  begin: (scenario: Scenario) => void;
  update: (fn: (call: DemoCall, now: number) => DemoCall) => void;
}
const Context = createContext<ReceptionStore | null>(null);

/** Synthetic cross-workspace state with locally saved terminal-call metadata. No phone or AI service. */
export function ReceptionProvider({
  children,
  sessionOnly = false,
  holdGreeting = false,
  initialSettings = defaultReceptionSettings,
}: {
  children: ReactNode;
  sessionOnly?: boolean;
  holdGreeting?: boolean;
  initialSettings?: ReceptionSettings;
}) {
  const [localSettings, setSettings] = useState(initialSettings);
  const settings = sessionOnly ? initialSettings : localSettings;
  const [calls, setCalls] = useState<DemoCall[]>([]);
  const [now, setNow] = useState(0);
  const [historyReady, setHistoryReady] = useState(sessionOnly);
  const [historyNotice, setHistoryNotice] = useState("");
  useEffect(() => {
    if (sessionOnly) return;
    try {
      setCalls(decodeReceptionHistory(window.localStorage.getItem(HISTORY_KEY)));
    } catch {
      setHistoryNotice("Browser history storage is unavailable. Calls will be session-only.");
    }
    setHistoryReady(true);
  }, [sessionOnly]);
  useEffect(() => {
    if (sessionOnly || !historyReady) return;
    try {
      window.localStorage.setItem(HISTORY_KEY, encodeReceptionHistory(calls));
    } catch {
      setHistoryNotice("Could not save local call history. Calls will be session-only.");
    }
  }, [calls, historyReady, sessionOnly]);
  const clearHistory = () => setCalls((prev) => prev.filter((call) => !terminal(call.status)));
  const active = calls.find((call) => !terminal(call.status));
  const audio = useReceptionAudio(active, holdGreeting);
  const pending = active?.status === "ringing" || active?.status === "transfer";
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      setCalls((prev) => prev.map((call) => tickCall(call, time)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [pending]);
  const begin = (scenario: Scenario) => {
    if (!historyReady) return;
    audio.unlock();
    const time = Date.now();
    setNow(time);
    const testId = sessionOnly ? crypto.randomUUID() : null;
    setCalls((prev) =>
      prev.some((call) => !terminal(call.status))
        ? prev
        : [
            startCall(testId ?? nextReceptionCallId(prev), settings, scenario, time),
            ...prev.slice(0, HISTORY_LIMIT - 1),
          ],
    );
  };
  const update: ReceptionStore["update"] = (fn) => {
    const time = Date.now();
    setNow(time);
    setCalls((prev) =>
      prev.map((call) => (!terminal(call.status) ? fn(tickCall(call, time), time) : call)),
    );
  };
  return (
    <Context.Provider
      value={{
        settings,
        setSettings,
        calls,
        active,
        now,
        begin,
        update,
        audio,
        historyReady,
        historyNotice,
        clearHistory,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useReception() {
  const context = useContext(Context);
  if (!context) throw new Error("ReceptionProvider is missing");
  return context;
}
