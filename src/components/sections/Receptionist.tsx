import { CloudReception } from "./CloudReception";
import { useEffect, useRef, useState } from "react";
import { Bot, Clock, Headset, PhoneCall, PhoneForwarded, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { MetricCard } from "@/components/shared/MetricCard";
import { SectionLink } from "@/components/layout/SectionLink";
import { useReception } from "@/lib/receptionist-store";
import { AppointmentBookingForm } from "./AppointmentBooking";
import { ReceptionInput } from "./ReceptionInput";
import {
  answerCall, endCall, requestCallback, requestTransfer, terminal, summarizeReception, topicLabels, receptionLanguages, workingDays, validClinicProfile, clinicIsOpen, greetingFor, hoursReply, recordDemoBooking,
  type CallStatus, type DemoCall, type ClinicProfile, type Language, type ReceptionSettings, type RoutingMode, type Scenario,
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
    Fictional call simulator. Optional AI request matching and cloud speech. No telephone calls are placed.
    Finished-call metadata and fixed enquiry topics are saved in this browser. Active calls, transcripts and settings reset on refresh. Never use real patient information.
  </div>;
}

export function ReceptionSettingsScreen() {
  const { settings, setSettings } = useReception();
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  const change = <K extends keyof ReceptionSettings>(key: K, value: ReceptionSettings[K]) => {
    setDraft(prev => ({ ...prev, [key]: value })); setSaved(false);
  };
  const profile = draft.profile;
  const changeProfile = <K extends keyof ClinicProfile>(key: K, value: ClinicProfile[K]) =>
    change("profile", { ...profile, [key]: value });
  const valid = validClinicProfile(profile);
  const toggles: { key: "overflow" | "afterHours" | "languageSwitch" | "handover" | "callback"; title: string; detail: string }[] = [
    { key: "overflow", title: "AI overflow", detail: "Answer immediately when staff are busy." },
    { key: "afterHours", title: "After-hours AI", detail: "Answer immediately when the clinic is closed." },
    { key: "languageSwitch", title: "Language switching", detail: "Allow responses in the selected or detected text-script language (English, Telugu or Hindi)." },
    { key: "handover", title: "Human handover", detail: "Allow the caller to request a transfer to staff." },
    { key: "callback", title: "Callback requests", detail: "Create a simulated callback when staff are unavailable." },
  ];
  return <>
    <PageHeader title="AI receptionist settings" description="Configure how calls are answered." />
    <DemoNotice />
    <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
      <SectionCard title="Clinic profile and call routing" contentClassName="space-y-5">
        <label className="block space-y-2 text-sm font-medium">
          Fictional clinic name
          <input className={inputClass} maxLength={80} value={profile.name} onChange={e => changeProfile("name", e.target.value)} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-2 text-sm font-medium">Opens at<input className={inputClass} type="time" value={profile.opens} onChange={e => changeProfile("opens", e.target.value)} /></label>
          <label className="block space-y-2 text-sm font-medium">Closes at<input className={inputClass} type="time" value={profile.closes} onChange={e => changeProfile("closes", e.target.value)} /></label>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Working days</legend>
          <div className="flex flex-wrap gap-2">
            {workingDays.map((day, i) => <label key={day} className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm">
              <input type="checkbox" className="accent-primary" checked={profile.days.includes(i)} onChange={e => changeProfile("days", e.target.checked ? [...profile.days, i] : profile.days.filter(d => d !== i))} />
              {day.slice(0, 3)}
            </label>)}
          </div>
          <p className="text-xs text-muted-foreground">Same-day schedule only. The schedule test uses this computer’s local time.</p>
        </fieldset>
        <fieldset className="space-y-2 border-t pt-4">
          <legend className="text-sm font-medium">Enabled languages</legend>
          <div className="flex flex-wrap gap-3">
            {receptionLanguages.map(lang => <label key={lang} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" className="accent-primary" checked={profile.languages.includes(lang)} disabled={profile.languages.length === 1 && profile.languages.includes(lang)} onChange={e => {
                const languages = e.target.checked ? [...profile.languages, lang] : profile.languages.filter(l => l !== lang);
                change("profile", { ...profile, languages, defaultLanguage: languages.includes(profile.defaultLanguage) ? profile.defaultLanguage : languages[0] ?? "English" });
              }} />{lang}
            </label>)}
          </div>
        </fieldset>
        <label className="block space-y-2 text-sm font-medium">
          Default greeting language
          <select className={inputClass} value={profile.defaultLanguage} onChange={e => changeProfile("defaultLanguage", e.target.value as Language)}>
            {profile.languages.map(lang => <option key={lang}>{lang}</option>)}
          </select>
        </label>
        {profile.languages.map(lang => <label key={lang} className="block space-y-2 text-sm font-medium">
          {lang} custom greeting (optional)
          <textarea rows={2} maxLength={300} value={profile.greetings[lang]} placeholder={greetingFor({...profile, greetings: {...profile.greetings, [lang]: ""}}, lang)} onChange={e => changeProfile("greetings", {...profile.greetings, [lang]: e.target.value})} className="w-full rounded-md border border-input bg-background p-2 text-sm" />
        </label>)}
        <p className="text-xs text-muted-foreground">Leave a greeting blank to use Sevanya's default. Use {"{clinic}"} for the fictional clinic name.</p>
        <div className="border-t pt-4 text-sm font-medium">Call routing</div>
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
          <Button disabled={!valid} onClick={() => { setSettings({...draft, profile: {...profile, name: profile.name.trim()}}); setSaved(true); }}>Save demo settings</Button>
          {!valid && <p role="status" className="text-xs text-muted-foreground">Enter a clinic name, select working days, and choose an opening time before closing time.</p>}
          {saved && <span role="status" className="text-sm text-muted-foreground">Saved for new calls in this session.</span>}
        </div>
      </SectionCard>
      <SectionCard title="Current saved configuration" contentClassName="space-y-4">
        <div className="rounded-lg border p-4 space-y-2">
          <p className="font-medium">{settings.profile.name}</p>
          <p className="text-sm text-muted-foreground">{hoursReply(settings.profile, "English")}</p>
          <p className="text-xs text-muted-foreground">{settings.profile.languages.join(", ")} · Default: {settings.profile.defaultLanguage}</p>
          <p className="text-sm">{greetingFor(settings.profile, settings.profile.defaultLanguage)}</p>
        </div>
        <div className="rounded-lg border p-4"><PhoneCall className="mb-2 size-5 text-primary" /><p className="font-medium">{modes[settings.mode]}</p><p className="text-sm text-muted-foreground">{settings.timeout}s timeout</p></div>
        <p className="text-sm text-muted-foreground">Settings apply to new simulated calls. Calls already in progress retain their original routing.</p>
        <Button asChild variant="outline"><SectionLink workspace="operations" section="call-centre">Test call routing</SectionLink></Button>
      </SectionCard>
    </div>
  </>;
}

export function ReceptionCallScreen({ staff }: { staff: boolean }) {
  const { active, now, settings, calls, begin, update, audio, historyReady } = useReception();
  const [scenario, setScenario] = useState<Scenario | "schedule">("normal");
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
          <select className={inputClass} value={scenario} disabled={!!active} onChange={e => setScenario(e.target.value as Scenario | "schedule")}>
            <option value="normal">Normal working hours</option>
            <option value="busy">All staff busy</option>
            <option value="closed">Clinic closed</option>
            <option value="schedule">Use configured schedule (local time)</option>
          </select>
        </label>
        <p className="text-sm font-medium">{(active?.settings ?? settings).profile.name}</p><p className="text-sm text-muted-foreground">{modes[(active?.settings ?? settings).mode]} · {(active?.settings ?? settings).timeout}s timeout</p>
        <Button disabled={!!active || !historyReady} onClick={() => begin(scenario === "schedule" ? (clinicIsOpen(settings.profile, new Date()) ? "normal" : "closed") : scenario)}><PhoneCall />Start simulated call</Button>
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
      <SectionCard title="Conversation" description="Ask about clinic hours, booking, staff assistance or a callback." contentClassName="space-y-3">
        {active?.status === "ai" && <CloudReception key={"cloud"+active.id} callId={active.id} language={active.language} languages={active.settings.profile.languages} />}
        {active?.status === "ai" && !audio.cloudCode && <ReceptionInput key={active.id} callId={active.id} initialLanguage={active.language} allowedLanguages={active.settings.profile.languages} />}
        {active?.status === "ai" && active.bookingRequested && !active.bookingId && <div className="rounded-lg border p-3 space-y-3">
          <p className="font-medium">Book requested consultation</p>
          <AppointmentBookingForm key={active.id} staff={staff} profile={active.settings.profile} onBooked={appointment =>
            update(call => call.id === active.id ? recordDemoBooking(call, appointment.id, appointment.date, appointment.time) : call)
          } />
        </div>}
        {active?.bookingId && <p className="rounded-lg border p-3 text-sm">Demo appointment {active.bookingId} scheduled. <Button asChild variant="link"><SectionLink workspace={staff ? "operations" : "patient"} section="appointments">View appointments</SectionLink></Button></p>}
        <div ref={transcriptRef} className="max-h-80 space-y-2 overflow-y-auto" aria-live="polite">
          {!latest?.messages.length && <p className="text-sm text-muted-foreground">{latest?.restoredSummary ? "Saved call summary available; the original transcript was not retained." : "No conversation turns yet. Start a call and wait for the AI, then speak or type a demo request."}</p>}
          {latest?.messages.map((message, i) => <div key={i} className={message.speaker === "AI" ? "rounded-lg border p-3" : "rounded-lg bg-accent p-3"}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{message.speaker} · {message.language}</p><p className="text-sm">{message.text}</p>
          </div>)}
        </div>
        {staff && latest && (latest.transferRequested || latest.status === "callback") && <HandoverSummary call={latest} />}
      </SectionCard>
    </div>
    {staff && <div className="mt-5"><SectionCard title="Call history" description={`${callbackCount} callback request(s) · fictional data`}>
      <CallHistory />
    </SectionCard></div>}
  </>;
}

function HandoverSummary({ call }: { call: DemoCall }) {
  const summary = summarizeReception(call);
  const lastEnquiry = call.messages.filter(message => message.speaker === "Caller").at(-1);
  const nextStep = call.status === "callback" ? "Callback requested — staff must arrange it in the real workflow." :
    call.status === "transfer" ? "Waiting for staff to accept the simulated transfer." :
    call.humanHandled ? "Staff connected during this call." :
    call.status === "ai" ? "Transfer timed out. The assistant has resumed." : "Transfer was not accepted before the call ended.";
  return <div className="space-y-2 rounded-lg border p-3 text-sm">
    <p className="font-medium">Handover summary</p>
    <dl className="grid gap-2 sm:grid-cols-[auto_1fr]">
      <dt className="text-muted-foreground">Enquiries</dt><dd>{summary.topics.map(topic => topicLabels[topic]).join(", ") || "None recorded"}</dd>
      <dt className="text-muted-foreground">Caller languages</dt><dd>{summary.languages.join(", ") || "Not recorded"}</dd>
      <dt className="text-muted-foreground">Last reply language</dt><dd>{call.language}</dd>
      {lastEnquiry && <><dt className="text-muted-foreground">Last caller request</dt><dd className="break-words">{lastEnquiry.text}</dd></>}
      <dt className="text-muted-foreground">Next step</dt><dd>{nextStep}</dd>
    </dl>
    <p className="text-xs text-muted-foreground">Rule-based summary of a fictional conversation, not a clinical assessment.</p>
  </div>;
}

function CallHistory() {
  const { calls, historyReady, historyNotice, clearHistory } = useReception();
  return <div className="space-y-3">
    {historyNotice && <p role="status" className="text-xs text-muted-foreground">{historyNotice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">Up to 50 recent finished calls stored on this browser only. No audio or transcripts are saved.</p>
      <Button size="sm" variant="outline" disabled={!historyReady || !calls.some(call => terminal(call.status))} onClick={clearHistory}>Clear finished history</Button>
    </div>
    {!historyReady ? <p className="text-sm text-muted-foreground">Loading local history…</p> : calls.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="border-b text-xs text-muted-foreground"><tr>{["Call", "Scenario", "Outcome", "Language", "Enquiries"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
      <tbody>{calls.map(call => {
        const summary = summarizeReception(call);
        return <tr className="border-b last:border-0" key={call.id}><td className="p-2 font-mono text-xs">{call.id}</td><td className="p-2 capitalize">{call.scenario}</td><td className="p-2">{statusLabels[call.status]}{call.humanHandled ? " · Staff" : call.aiHandled ? " · AI" : ""}</td><td className="p-2">{call.language}</td><td className="p-2">{summary.topics.map(topic => topicLabels[topic]).join(", ") || "—"}<span className="block text-xs text-muted-foreground">{summary.callerTurns} caller turn(s)</span></td></tr>;
      })}</tbody>
    </table></div> : <p className="text-sm text-muted-foreground">No simulated calls yet.</p>}
  </div>;
}

export function ReceptionAnalyticsScreen() {
  const { calls } = useReception();
  const finished = calls.filter(call => terminal(call.status));
  return <>
    <PageHeader title="Call analytics" description="Measures generated from retained fictional calls, not clinic performance." />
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
