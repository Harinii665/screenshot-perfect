import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { defaultReceptionSettings, tickCall, startCall, terminal, type DemoCall, type ReceptionSettings, type Scenario } from "./receptionist";

import { useReceptionAudio, type ReceptionAudio } from "./receptionist-audio";

interface ReceptionStore {
  audio: ReceptionAudio;
  settings: ReceptionSettings;
  setSettings: (settings: ReceptionSettings) => void;
  calls: DemoCall[];
  active: DemoCall | undefined;
  now: number;
  begin: (scenario: Scenario) => void;
  update: (fn: (call: DemoCall, now: number) => DemoCall) => void;
}
const Context = createContext<ReceptionStore | null>(null);

/** Synthetic, cross-workspace state; resets on refresh. No phone or AI service. */
export function ReceptionProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(defaultReceptionSettings);
  const [calls, setCalls] = useState<DemoCall[]>([]);
  const [now, setNow] = useState(0);
  const active = calls.find(call => !terminal(call.status));
  const audio = useReceptionAudio(active);
  const pending = active?.status === "ringing" || active?.status === "transfer";
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      setCalls(prev => prev.map(call => tickCall(call, time)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [pending]);
  const begin = (scenario: Scenario) => {
    audio.unlock();
    const time = Date.now();
    setNow(time);
    setCalls(prev => prev.some(call => !terminal(call.status)) ? prev :
      [startCall(`CALL-${String(prev.length + 1).padStart(3, "0")}`, settings, scenario, time), ...prev]);
  };
  const update: ReceptionStore["update"] = fn => {
    const time = Date.now();
    setNow(time);
    setCalls(prev => prev.map(call => !terminal(call.status) ? fn(tickCall(call, time), time) : call));
  };
  return <Context.Provider value={{ settings, setSettings, calls, active, now, begin, update, audio }}>{children}</Context.Provider>;
}
export function useReception() {
  const context = useContext(Context);
  if (!context) throw new Error("ReceptionProvider is missing");
  return context;
}
