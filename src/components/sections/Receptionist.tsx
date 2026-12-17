import { useEffect, useRef, useState } from "react";
import { Bot, Clock, Headset, PhoneCall, PhoneForwarded, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { MetricCard } from "@/components/shared/MetricCard";
import { SectionLink } from "@/components/layout/SectionLink";
import { useReception } from "@/lib/receptionist-store";
import {
  answerCall, endCall, requestCallback, requestTransfer, sampleConversation, terminal,
  type CallStatus, type Language, type ReceptionSettings, type RoutingMode, type Scenario,
} from "@/lib/receptionist";

const statusLabels: Record<CallStatus, string> = {
  ringing: "Ringing reception", ai: "AI receptionist", human: "Human staff connected",
  transfer: "Waiting for staff transfer", callback: "Callback requested", completed: "Ended", missed: "Missed call",
};
const inputClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
const modes: Record<RoutingMode, string> = {
  hybrid: "Human first, AI fallback", ai: "AI first", human: "Human only",
};

function DemoNotice() {
  return <div className="mb-5 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-muted-foreground">
    Simulation · fictional calls with scripted responses and browser-generated audio. No microphone, AI model or telephone service is connected.
    Changes are shared across workspaces in this tab and reset on refresh.
  </div>;
}

export function ReceptionSettingsScreen() {
  const { settings, setSettings } = useReception();
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  const change = <K extends keyof ReceptionSettings>(key: K, value: ReceptionSettings[K]) => {
    setDraft(prev => ({ ...prev, [key]: value })); setSaved(false);
  };
  const toggles: { key: "overflow" | "afterHours" | "languageSwitch" | "handover" | "callback"; title: string; detail: string }[] = [
    { key: "overflow", title: "AI overflow", detail: "Answer immediately when staff are busy." },
    { key: "afterHours", title: "After-hours AI", detail: "Answer immediately when the clinic is closed." },
    { key: "languageSwitch", title: "Language switching", detail: "Simulate switching between English, Telugu and Hindi." },
    { key: "handover", title: "Human handover", detail: "Allow the caller to request a transfer to staff." },
    { key: "callback", title: "Callback requests", detail: "Create a simulated callback when staff are unavailable." },
  ];
  return <>
    <PageHeader title="AI receptionist settings" description="Configure how calls are answered." />
    <DemoNotice />
    <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
      <SectionCard title="Call routing" contentClassName="space-y-5">
        <label className="block space-y-2 text-sm font-medium">
          Answering mode
          <select className={inputClass} value={draft.mode} onChange={e => change("mode", e.target.value as RoutingMode)}>
            {Object.entries(modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium">
          Staff answer timeout · {draft.timeout} seconds
          <input type="range" min={5} max={60} step={5} value={draft.timeout} onChange={e => change("timeout", Number(e.target.value))} className="block w-full accent-primary" />
          <span className="block text-xs font-normal text-muted-foreground">25 or 30 seconds, or another clinic-selected interval. Also used for transfer attempts.</span>
        </label>
        {toggles.map(t => <label key={t.key} className="flex items-start justify-between gap-4 border-t pt-4">
          <span><span className="block text-sm font-medium">{t.title}</span><span className="text-xs text-muted-foreground">{t.detail}</span></span>
          <input type="checkbox" className="mt-1 size-4 accent-primary" checked={draft[t.key]} disabled={draft.mode === "human"} onChange={e => change(t.key, e.target.checked)} />
        </label>)}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => { setSettings(draft); setSaved(true); }}>Save demo settings</Button>
          {saved && <span role="status" className="text-sm text-muted-foreground">Saved for new calls in this session.</span>}
        </div>
      </SectionCard>
      <SectionCard title="Current routing" contentClassName="space-y-4">
        <div className="rounded-lg border p-4"><PhoneCall className="mb-2 size-5 text-primary" /><p className="font-medium">{modes[settings.mode]}</p><p className="text-sm text-muted-foreground">{settings.timeout}s timeout</p></div>
        <p className="text-sm text-muted-foreground">Settings apply to new simulated calls. Calls already in progress retain their original routing.</p>
        <Button asChild variant="outline"><SectionLink workspace="operations" section="call-centre">Test call routing</SectionLink></Button>
      </SectionCard>
    </div>
  </>;
}

export function ReceptionCallScreen({ staff }: { staff: boolean }) {
  const { active, now, settings, calls, begin, update, audio } = useReception();
  const [scenario, setScenario] = useState<Scenario>("normal");
  const latest = active ?? calls[0];
  const transcriptRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [latest?.id, latest?.messages.length]);
  const pending = active?.status === "ringing" || active?.status === "transfer";
  const seconds = active && pending ? Math.max(0, Math.ceil((active.deadline - now) / 1000)) : 0;
  const callbackCount = calls.filter(call => call.status === "callback").length;
  return <>
    <PageHeader title={staff ? "Call centre" : "Voice receptionist demo"} description={staff ? "Handle simulated calls and handover requests." : "Try a fictional reception conversation and request human assistance."} actions={
      <Button variant="outline" aria-pressed={!audio.enabled} onClick={() => audio.setEnabled(!audio.enabled)}>{audio.enabled ? <Volume2 /> : <VolumeX />}{audio.enabled ? "Mute sound" : "Enable sound"}</Button>
    } />
    <DemoNotice />
    {audio.notice && <p role="status" className="mb-4 rounded-lg border p-3 text-sm text-muted-foreground">{audio.notice}</p>}
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionCard title="Incoming call simulator" contentClassName="space-y-4">
        <label className="block space-y-2 text-sm font-medium">
          Clinic availability
          <select className={inputClass} value={scenario} disabled={!!active} onChange={e => setScenario(e.target.value as Scenario)}>
            <option value="normal">Normal working hours</option>
            <option value="busy">All staff busy</option>
            <option value="closed">Clinic closed</option>
          </select>
        </label>
        <p className="text-sm text-muted-foreground">{modes[settings.mode]} · {settings.timeout}s timeout</p>
        <Button disabled={!!active} onClick={() => begin(scenario)}><PhoneCall />Start simulated call</Button>
        {latest && <div className="rounded-lg border bg-accent/30 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-xs text-muted-foreground">{latest.id}</span>
            <span role="status" className="rounded-full bg-card px-3 py-1 text-sm font-medium">{statusLabels[latest.status]}</span>
          </div>
          {pending && <div><p className="text-3xl font-semibold tabular-nums">{seconds}s</p><p className="text-xs text-muted-foreground">Time remaining for staff to answer</p><progress aria-label="Remaining ringing time" className="mt-2 w-full accent-primary" max={latest.settings.timeout} value={seconds} /></div>}
          {active?.status === "ai" && <p className="text-sm"><Bot className="mr-1 inline size-4 text-primary" /> AI receptionist connected (simulated) · {active.language}</p>}
          {active?.status === "ai" && active.transferRequested && <p className="text-xs text-muted-foreground">Staff transfer attempted; if unanswered, the AI resumes and can offer a callback.</p>}
          <div className="flex flex-wrap gap-2">
            {staff && pending && <Button onClick={() => update(answerCall)}><Headset />Answer as staff</Button>}
            {active?.status === "ai" && active.settings.handover && <Button variant="outline" onClick={() => update(requestTransfer)}><PhoneForwarded />Request staff</Button>}
            {active?.status === "ai" && active.settings.callback && <Button variant="outline" onClick={() => update(requestCallback)}>Request callback</Button>}
            {active && <Button variant="destructive" onClick={() => update(endCall)}>End call</Button>}
          </div>
          {!staff && pending && <Button asChild variant="link"><SectionLink workspace="operations" section="call-centre">Open staff simulator</SectionLink></Button>}
        </div>}
      </SectionCard>
      <SectionCard title="Conversation" description="Scripted sample turns demonstrate multilingual speech when a matching voice is available." contentClassName="space-y-3">
        {active?.status === "ai" && <div className="flex flex-wrap gap-2">
          {(["English", "Telugu", "Hindi"] as Language[]).map(language => <Button key={language} variant="outline" size="sm" onClick={() => update(call => sampleConversation(call, language))}>Sample {language}</Button>)}
        </div>}
        {active?.status === "ai" && <Button variant="ghost" size="sm" disabled={!audio.enabled} onClick={audio.replay}><Volume2 />Replay last response</Button>}
        <div ref={transcriptRef} className="max-h-80 space-y-2 overflow-y-auto" aria-live="polite">
          {!latest?.messages.length && <p className="text-sm text-muted-foreground">No conversation turns yet. Start a call and wait for the AI, then choose a sample language.</p>}
          {latest?.messages.map((message, i) => <div key={i} className={message.speaker === "AI" ? "rounded-lg border p-3" : "rounded-lg bg-accent p-3"}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{message.speaker} · {message.language}</p><p className="text-sm">{message.text}</p>
          </div>)}
        </div>
        {staff && latest?.transferRequested && <div className="rounded-lg border p-3 text-sm"><p className="font-medium">Handover context</p><p className="mt-1 text-muted-foreground">Caller requested a human. Last conversation language: {latest.language}. {latest.messages.filter(message => message.speaker === "Caller").length} scripted enquiry turn(s). See transcript above.</p></div>}
      </SectionCard>
    </div>
    {staff && <div className="mt-5"><SectionCard title="Session call history" description={`${callbackCount} callback request(s) · fictional data`}>
      <CallHistory />
    </SectionCard></div>}
  </>;
}

function CallHistory() {
  const { calls } = useReception();
  return calls.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead className="border-b text-xs text-muted-foreground"><tr>{["Call", "Scenario", "Outcome", "Language"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
    <tbody>{calls.map(call => <tr className="border-b last:border-0" key={call.id}><td className="p-2 font-mono text-xs">{call.id}</td><td className="p-2 capitalize">{call.scenario}</td><td className="p-2">{statusLabels[call.status]}{call.humanHandled ? " · Staff" : call.aiHandled ? " · AI" : ""}</td><td className="p-2">{call.language}</td></tr>)}</tbody>
  </table></div> : <p className="text-sm text-muted-foreground">No simulated calls yet.</p>;
}

export function ReceptionAnalyticsScreen() {
  const { calls } = useReception();
  const finished = calls.filter(call => terminal(call.status));
  return <>
    <PageHeader title="Call analytics" description="Measures generated from this simulation session, not clinic performance." />
    <DemoNotice />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Total calls" value={calls.length} icon={PhoneCall} />
      <MetricCard label="AI answered" value={calls.filter(c => c.aiHandled).length} icon={Bot} />
      <MetricCard label="Staff connected" value={calls.filter(c => c.humanHandled).length} icon={Headset} />
      <MetricCard label="Callback requests" value={calls.filter(c => c.status === "callback").length} icon={Clock} />
    </div>
    <div className="mt-5"><SectionCard title="Call outcomes" description={`${finished.length} finished · ${calls.filter(c => c.status === "missed").length} missed · AI and staff counts may overlap.`}><CallHistory /></SectionCard></div>
  </>;
}
