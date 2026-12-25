import { callLabel } from "@/lib/activity7";
import { CallbackContact } from "./Continuity";
import { useEffect, useRef, useState } from "react";
import { PhoneCall, PhoneForwarded, Headset, Volume2, VolumeX, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PortalPatientDialog } from "@/components/shared/PortalPatientDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { stopDraft } from "@/lib/reception-phrases";
import { ReceptionProvider, useReception } from "@/lib/receptionist-store";
import {
  answerCall,
  endCall,
  requestCallback,
  requestTransfer,
  summarizeReception,
  topicLabels,
  type Language,
  type Scenario,
  type CallStatus,
} from "@/lib/receptionist";
import {
  browserTestSummary,
  bookedDuringCall,
  uncertainCallBooking,
  canManageCalls,
  isBrowserTest,
  privateReceptionSettings,
  testCallMetadata,
} from "@/lib/portal-reception";
import { canBook } from "@/lib/portal-appointments";
import { normalizePatientPhone, searchPatients } from "@/lib/portal-registration";
import {
  logPortalTestCall,
  createPortalLinkedCallback,
  updatePortalCallback,
  matchPortalBookingPatient,
  getPortalAvailability,
  bookPortalAppointment,
  registerPortalPatient,
  understandPortalReception,
} from "@/lib/portal.functions";
import type { PortalWorkspace } from "@/lib/portal-types";
import {
  advanceBooking,
  bookingPrompt,
  startBooking,
  bookingIdentityStep,
  type BookingState,
  type BookingTurnHandler,
} from "@/lib/portal-conversation";
import { ReceptionInput } from "./ReceptionInput";
import { CloudReception } from "./CloudReception";

type Props = { workspace: PortalWorkspace; refresh: () => void };
type SavedCall = PortalWorkspace["calls"][number];
type Callback = PortalWorkspace["callbacks"][number];
const field = "h-10 w-full rounded-md border bg-background px-3 text-sm";
const label = "block space-y-1 text-sm font-medium";
const humanize = (s: string) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).replaceAll("_", " ") : "";
const callStatus: Record<CallStatus, string> = {
  ringing: "Ringing reception",
  ai: "AI receptionist",
  human: "Staff connected (simulated)",
  transfer: "Waiting for staff",
  callback: "Callback requested",
  completed: "Call ended",
  missed: "Missed call",
};

export function PortalCallCentre({ workspace: w, refresh }: Props) {
  const [holdGreeting, hold] = useState(false);
  const [callbackCall, setCallbackCall] = useState<SavedCall | null>(null);
  const [booking, setBooking] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  if (!w.organization.isFictional || !canManageCalls(w.role)) return null;
  const settings = privateReceptionSettings(w.clinic);
  const calls = w.calls.filter(
    (c) =>
      (status === "all" || c.status === status) &&
      [
        c.category,
        c.language,
        c.status,
        c.outcome ?? "",
        isBrowserTest(c.handoverNotes) ? "browser test" : "",
      ].some((value) => value.toLowerCase().includes(search.trim().toLowerCase())),
  );
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
        Browser-based test calls only. No telephone connection. Use fictional phrases and records.
        Closed-scenario calls save automatically when ended. Save other calls manually before
        leaving. Audio and transcripts are not saved to the organisation's database.
      </div>
      {settings ? (
        <ReceptionProvider sessionOnly holdGreeting={holdGreeting} initialSettings={settings}>
          <PrivateSimulator hold={hold} workspace={w} refresh={refresh} />
        </ReceptionProvider>
      ) : (
        <SectionCard title="Incoming call simulator">
          <p className="text-sm text-muted-foreground">
            Configure valid clinic hours and languages before testing calls.
          </p>
        </SectionCard>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Call history"
          description="Latest 50 saved calls from this organisation."
          contentClassName="space-y-3"
        >
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <label className="relative">
              <span className="sr-only">Search calls</span>
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <input
                className={field + " pl-9"}
                placeholder="Language, enquiry or outcome"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              className={field}
              aria-label="Call status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="callback">Callback requested</option>
              <option value="missed">Missed</option>
            </select>
          </div>
          {!calls.length && (
            <p className="text-sm text-muted-foreground">No matching saved calls.</p>
          )}
          <ul className="divide-y text-sm">
            {calls.map((c) => {
              const browserTest = isBrowserTest(c.handoverNotes);
              const linkedCallbacks = w.callbacks.filter((cb) => cb.callId === c.id);
              const linked = linkedCallbacks.length > 0;
              const callbackNeeded =
                browserTest && c.status === "callback" && c.outcome !== "callback_scheduled";
              return (
                <li key={c.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {humanize(c.category)} · {c.language}
                    </p>
                    <StatusBadge
                      status={
                        callLabel(c.category, c.status, c.outcome, c.handoverNotes) ||
                        humanize(c.status)
                      }
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {new Date(c.startedAt).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: w.clinic?.timezone ?? "Asia/Kolkata",
                    })}{" "}
                    · {browserTest ? "Browser test" : "Stored record"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {linked || c.outcome === "callback_scheduled"
                      ? "Callback request saved"
                      : c.outcome
                        ? humanize(c.outcome)
                        : c.status === "callback"
                          ? "Callback not yet arranged"
                          : c.status === "completed"
                            ? callLabel(c.category, c.status, c.outcome, c.handoverNotes)
                            : "No outcome recorded"}
                  </p>
                  {browserTest && (
                    <p className="text-xs text-muted-foreground">
                      {browserTestSummary(c.handoverNotes)}
                    </p>
                  )}
                  {callbackNeeded && !linked && (
                    <Button size="sm" variant="outline" onClick={() => setCallbackCall(c)}>
                      Create callback request
                    </Button>
                  )}
                  {linked && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>Linked callback status:</span>
                      {linkedCallbacks.map((cb) => (
                        <StatusBadge key={cb.id} status={humanize(cb.status)} />
                      ))}
                    </div>
                  )}
                  {bookedDuringCall(c.handoverNotes) && (
                    <p className="text-sm font-medium">Appointment booked during call.</p>
                  )}
                  {uncertainCallBooking(c.handoverNotes) && (
                    <p className="text-sm font-medium">
                      Booking unconfirmed. Check Registration and Appointments before retrying.
                    </p>
                  )}
                  {browserTest &&
                    !bookedDuringCall(c.handoverNotes) &&
                    !uncertainCallBooking(c.handoverNotes) &&
                    (c.category === "booking" ||
                      browserTestSummary(c.handoverNotes)?.includes("booking")) &&
                    canBook(w.role) &&
                    !!w.clinic && (
                      <Button size="sm" variant="outline" onClick={() => setBooking(true)}>
                        Open appointment booking
                      </Button>
                    )}
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <PortalCallbacks workspace={w} refresh={refresh} />
      </div>
      {callbackCall && (
        <LinkedCallbackDialog
          workspace={w}
          call={callbackCall}
          close={() => setCallbackCall(null)}
          refresh={refresh}
        />
      )}
      {booking && (
        <PortalPatientDialog
          workspace={w}
          initialMode="booking"
          onClose={() => setBooking(false)}
          refresh={refresh}
        />
      )}
    </div>
  );
}

function PrivateSimulator({
  workspace: w,
  refresh,
  hold,
}: Props & { hold: (on: boolean) => void }) {
  const { active, calls, now, settings, begin, update, audio, clearHistory } = useReception();
  const [autoVoice, setAutoVoice] = useState(true);
  const [afterCall, setAfterCall] = useState("");
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resolved, setResolved] = useState(false);
  const [discard, setDiscard] = useState(false);
  const busyRef = useRef(false);
  const [bookingState, setBookingState] = useState<BookingState | null>(null);
  const bookingRef = useRef<BookingState | null>(null);
  const repeatedStep = useRef(0);
  const bookingBusyRef = useRef(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [staffBooking, setStaffBooking] = useState(false);
  const [extraPatients, setExtraPatients] = useState<PortalWorkspace["patients"]>([]);
  const mayBook =
    canBook(w.role) && !!w.clinic && w.practitioners.some((p) => p.isActive && p.isBookable);
  function changeBooking(state: BookingState | null) {
    if (!state || state.step !== bookingRef.current?.step) repeatedStep.current = 0;
    bookingRef.current = state;
    setBookingState(state);
  }
  const latest = active ?? calls[0];
  const pending = active?.status === "ringing" || active?.status === "transfer";
  const finished = !!latest && !active;
  const summary = latest ? summarizeReception(latest) : null;
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [latest?.id, latest?.messages.length]);

  const onBookingTurn: BookingTurnHandler = async (text, language, intent, signal) => {
    if (!active || active.status !== "ai" || !mayBook || signal?.aborted) return false;
    if (!active.settings.profile.languages.includes(language)) return false;
    if (!active.settings.languageSwitch) language = active.language;
    const current = bookingRef.current;
    if (bookingBusyRef.current) return true;
    if (
      (!current ||
        current.step === "done" ||
        current.step === "uncertain" ||
        current.step === "staff") &&
      intent !== "booking"
    )
      return false;
    // Fixed administrative requests keep their existing handover behaviour during booking.
    if (current && (intent === "staff" || intent === "callback")) {
      const enabled = intent === "staff" ? active.settings.handover : active.settings.callback;
      if (enabled) changeBooking(null);
      return false;
    }
    const callId = active.id;
    function addTurn(message: string, privateInput: boolean, bookedId?: string, uncertain = false) {
      update((call) =>
        call.id !== callId || call.status !== "ai"
          ? call
          : {
              ...call,
              language,
              bookingRequested: true,
              ...(bookedId ? { bookingId: bookedId } : {}),
              ...(uncertain ? { bookingUncertain: true } : {}),
              messages: [
                ...call.messages,
                {
                  speaker: "Caller",
                  language,
                  text: privateInput ? "[Booking identity details withheld]" : text,
                  intent: "booking",
                },
                { speaker: "AI", language, text: message },
              ],
            },
      );
    }
    if (
      current &&
      !["done", "staff", "uncertain", "registrationUncertain"].includes(current.step) &&
      stopDraft(text)
    ) {
      changeBooking(null);
      addTurn(
        {
          English: "I've stopped this booking. No existing appointment has been changed.",
          Telugu: "ఈ బుకింగ్ ఆపేశాను. ముందే బుక్ చేసిన అపాయింట్‌మెంట్స్ ఏవీ మార్చలేదు.",
          Hindi: "ये बुकिंग रोक दी है। पहले से बुक कोई अपॉइंटमेंट नहीं बदला है।",
        }[language],
        bookingIdentityStep(current),
      );
      update((call) => (call.id === callId ? { ...call, bookingRequested: false } : call));
      return true;
    }
    if (!current) {
      // Do not start a second booking for the same call.
      if (active.bookingId || active.bookingUncertain) return true;
      changeBooking(startBooking(text, w));
      addTurn(bookingPrompt(language), false);
      return true;
    }
    bookingBusyRef.current = true;
    setBookingBusy(true);
    try {
      const result = await advanceBooking(current, text, language, w, {
        register: (data) => registerPortalPatient({ data }),
        identify: (data) => matchPortalBookingPatient({ data }),
        availability: (data) => getPortalAvailability({ data }),
        book: (data) => bookPortalAppointment({ data }),
      });
      // A successful database write must still be reflected if only the input widget was unmounted.
      if (
        signal?.aborted &&
        !result.bookedId &&
        !result.registeredPatient &&
        !["uncertain", "registrationUncertain"].includes(result.state.step)
      )
        return true;
      if (result.registeredPatient) {
        const patient = {
          ...result.registeredPatient,
          registration: "pending",
          email: null,
          hasAccount: false,
        };
        setExtraPatients((previous) => [...previous.filter((p) => p.id !== patient.id), patient]);
        toast.success("Patient registered; review pending");
      }
      const repeat =
        current.step === result.state.step && result.message === active.messages.at(-1)?.text;
      repeatedStep.current = repeat ? repeatedStep.current + 1 : 0;
      const hint = repeatedStep.current
        ? {
            English:
              "If I missed that, pause the microphone and type your answer or ask staff for help. ",
            Telugu: "మైక్ పాజ్ చేసి మీ జవాబు టైప్ చేయొచ్చు లేదా స్టాఫ్ హెల్ప్ తీసుకోవచ్చు. ",
            Hindi: "माइक रोककर अपना जवाब टाइप कर सकते हैं या स्टाफ की मदद ले सकते हैं। ",
          }[language]
        : "";
      changeBooking(result.state);
      addTurn(
        hint + result.message,
        bookingIdentityStep(current),
        result.bookedId,
        ["uncertain", "registrationUncertain"].includes(result.state.step),
      );
      if (result.bookedId) toast.success("Appointment booked during call");
      return true;
    } finally {
      bookingBusyRef.current = false;
      setBookingBusy(false);
    }
  };
  function resetBooking() {
    changeBooking(null);
    setStaffBooking(false);
  }

  const attempted = useRef("");
  useEffect(() => {
    if (
      finished &&
      latest?.scenario === "closed" &&
      attempted.current !== latest.id &&
      !busyRef.current
    ) {
      attempted.current = latest.id;
      void save();
    }
  });
  async function save() {
    if (!latest || busyRef.current) return;
    const data = testCallMetadata(w.organization.id, latest, resolved);
    if (!data) {
      setError("End the test call before saving it.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await logPortalTestCall({ data });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (
        latest.scenario === "closed" &&
        !latest.bookingId &&
        !resolved &&
        w.role === "operations_staff" &&
        latest.settings.callback
      )
        setAfterCall(result.callId);
      toast.success("Test call saved", {
        description:
          latest.status === "callback"
            ? "Create the callback request from Call history."
            : latest.bookingId
              ? "Appointment already booked during this call."
              : latest.bookingUncertain
                ? "Check Registration and Appointments before retrying."
                : latest.bookingRequested
                  ? "Open appointment booking from Call history."
                  : "Saved to this organisation.",
      });
      clearHistory();
      resetBooking();
      refresh();
    } catch {
      setError("Save not confirmed. Retry this same test call or check call history.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Incoming call simulator" contentClassName="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {settings.profile.name} · {humanize(settings.mode)} · {settings.timeout}s timeout
          </p>
          <Button size="sm" variant="outline" onClick={() => audio.setEnabled(!audio.enabled)}>
            {audio.enabled ? <Volume2 /> : <VolumeX />}
            {audio.enabled ? "Mute sound" : "Enable sound"}
          </Button>
        </div>
        <label className={label}>
          Scenario
          <select
            className={field}
            value={scenario}
            disabled={!!latest || busy}
            onChange={(e) => setScenario(e.target.value as Scenario)}
          >
            <option value="normal">Normal working hours</option>
            <option value="busy">All staff busy</option>
            <option value="closed">Clinic closed</option>
          </select>
        </label>
        {!latest && (
          <label className="block text-sm">
            <input
              type="checkbox"
              checked={autoVoice}
              onChange={(e) => setAutoVoice(e.target.checked)}
            />{" "}
            Start AI voice automatically on AI pickup. Starting the simulation allows microphone use
            and Sarvam processing for fictional requests. Uncheck for typing.
          </label>
        )}
        {afterCall && !latest && (
          <CallbackContact
            key={afterCall}
            w={w}
            id={afterCall}
            done={() => {
              setAfterCall("");
              refresh();
            }}
          />
        )}
        <Button
          disabled={!!latest || busy}
          onClick={() => {
            setResolved(false);
            setError("");
            resetBooking();
            setAfterCall("");
            hold(autoVoice);
            begin(scenario);
          }}
        >
          <PhoneCall />
          Start simulated call
        </Button>
        {latest && (
          <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">{latest.language}</span>
              <StatusBadge status={callStatus[latest.status]} />
            </div>
            {pending && (
              <p className="text-2xl font-semibold tabular-nums">
                {Math.max(0, Math.ceil((latest.deadline - now) / 1000))}s{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  remaining for staff
                </span>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {pending && (
                <Button onClick={() => update(answerCall)}>
                  <Headset />
                  Answer as staff
                </Button>
              )}
              {active?.status === "ai" && active.settings.handover && (
                <Button
                  disabled={bookingBusy || staffBooking}
                  variant="outline"
                  onClick={() => {
                    resetBooking();
                    update(requestTransfer);
                  }}
                >
                  <PhoneForwarded />
                  Request staff
                </Button>
              )}
              {active?.status === "ai" && active.settings.callback && (
                <Button
                  disabled={bookingBusy || staffBooking}
                  variant="outline"
                  onClick={() => {
                    resetBooking();
                    update(requestCallback);
                  }}
                >
                  Request callback
                </Button>
              )}
              {active && (
                <Button
                  disabled={bookingBusy || staffBooking}
                  variant="destructive"
                  onClick={() => {
                    resetBooking();
                    update(endCall);
                  }}
                >
                  End call
                </Button>
              )}
            </div>
            {finished && (
              <>
                {latest.status === "completed" && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={resolved}
                      disabled={busy}
                      onChange={(e) => setResolved(e.target.checked)}
                    />
                    Enquiry resolved during test
                  </label>
                )}
                {latest.status === "callback" && (
                  <p className="text-sm text-muted-foreground">
                    Save this call first. Then create a callback using an existing patient's saved
                    phone number.
                  </p>
                )}
                {latest.bookingId && (
                  <p className="text-sm font-medium">
                    Appointment already saved. Saving the call only saves its history.
                  </p>
                )}
                {latest.bookingUncertain && (
                  <p role="alert" className="text-sm">
                    Check Registration and Appointments before trying to book again.
                  </p>
                )}
                {latest.bookingRequested && !latest.bookingId && !latest.bookingUncertain && (
                  <p className="text-sm text-muted-foreground">
                    Save this call, then use Open appointment booking from call history.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={save}>
                    {busy ? "Saving…" : "Save call record"}
                  </Button>
                  <Button disabled={busy} variant="outline" onClick={() => setDiscard(true)}>
                    Discard test
                  </Button>
                </div>
                {error && (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
              </>
            )}
          </div>
        )}
        {audio.notice && (
          <p role="status" className="text-xs text-muted-foreground">
            {audio.notice}
          </p>
        )}
      </SectionCard>
      <SectionCard
        title="Conversation"
        description="Test opening hours, booking enquiries, staff handover and callbacks."
        contentClassName="space-y-3"
      >
        {active?.status === "ai" && !staffBooking && (
          <CloudReception
            privateOrg={w.organization.id}
            autoVoice={autoVoice}
            onReady={() => hold(false)}
            key={"cloud" + active.id}
            callId={active.id}
            language={active.language}
            languages={active.settings.profile.languages}
            bookingActive={
              !!bookingState && !["done", "staff", "uncertain"].includes(bookingState.step)
            }
            onBookingTurn={onBookingTurn}
            extendedSpeechTurn={
              !!bookingState &&
              ["phone", "birth", "newPhone", "newBirth"].includes(bookingState.step)
            }
            canChooseNewPatient={
              !!bookingState && ["name", "phone", "birth"].includes(bookingState.step)
            }
            allowAIUnderstanding={!bookingState && !active.bookingRequested}
          />
        )}
        {active?.status === "ai" && !audio.cloudCode && !staffBooking && (
          <ReceptionInput
            key={active.id}
            callId={active.id}
            initialLanguage={active.language}
            allowedLanguages={active.settings.profile.languages}
            bookingActive={
              !!bookingState && !["done", "staff", "uncertain"].includes(bookingState.step)
            }
            onBookingTurn={onBookingTurn}
            assistant={
              !bookingState && !active.bookingRequested
                ? (text, language) =>
                    understandPortalReception({
                      data: {
                        organizationId: w.organization.id,
                        text,
                        language,
                        fictionalOnly: true,
                      },
                    })
                : undefined
            }
          />
        )}
        {active?.status === "ai" &&
          bookingState &&
          ["name", "phone", "birth", "newName", "newPhone", "newBirth"].includes(
            bookingState.step,
          ) && (
            <p className="rounded-md border bg-muted/30 p-2 text-xs text-muted-foreground">
              If speech recognition repeats a question, type the fictional name, phone number or
              date of birth exactly as requested.
            </p>
          )}
        {active?.status === "ai" &&
          bookingState &&
          !["staff", "done", "uncertain", "registrationUncertain"].includes(bookingState.step) && (
            <div className="rounded-lg border bg-accent/30 p-3 text-sm" aria-label="Booking help">
              <p className="font-medium">
                Booking ·{" "}
                {bookingIdentityStep(bookingState)
                  ? "Patient details"
                  : bookingState.step === "doctor"
                    ? "Choose a doctor"
                    : bookingState.step === "confirm"
                      ? "Review the appointment"
                      : "Choose a time"}
              </p>
              <p className="mt-1 text-xs">
                Say “repeat” or ask for clinic hours without losing your place.
                {bookingIdentityStep(bookingState)
                  ? " Say “start over” to re-enter details."
                  : " Say “change doctor” to choose again."}
                {["slot", "confirm"].includes(bookingState.step) &&
                  " Try “change time” or “tomorrow morning”. Only confirm after checking the doctor, date and time."}
              </p>
            </div>
          )}
        {active && bookingState?.step === "newConfirm" && (
          <div className="rounded-md border p-3 space-y-1 text-sm" role="status">
            <p className="font-medium">Review fictional registration</p>
            <dl className="space-y-1">
              <div>
                <dt className="inline font-medium">Name: </dt>
                <dd className="inline">{bookingState.name}</dd>
              </div>
              <div>
                <dt className="inline font-medium">Phone: </dt>
                <dd className="inline">{bookingState.phone}</dd>
              </div>
              <div>
                <dt className="inline font-medium">Date of birth: </dt>
                <dd className="inline">{bookingState.birthDate}</dd>
              </div>
            </dl>
            <p>
              No patient record has been created. Say or type confirm to register, or no to correct
              the details.
            </p>
          </div>
        )}
        {active?.status === "ai" &&
          (bookingState?.step === "newConfirm" || bookingState?.step === "confirm") &&
          !staffBooking && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={bookingBusy}
                onClick={() => {
                  if (bookingRef.current === bookingState)
                    void onBookingTurn("confirm", active.language);
                }}
              >
                {bookingState.step === "newConfirm"
                  ? "Confirm registration"
                  : "Confirm appointment"}
              </Button>
              <Button
                variant="outline"
                disabled={bookingBusy}
                onClick={() => {
                  if (bookingRef.current === bookingState)
                    void onBookingTurn("no", active.language);
                }}
              >
                {bookingState.step === "newConfirm" ? "Correct details" : "Choose another date"}
              </Button>
            </div>
          )}
        {active?.bookingRequested && (
          <div className="rounded-md border p-3 space-y-2 text-sm">
            {active.bookingId ? (
              <p className="font-medium">
                Appointment booked during call. No further booking is required.
              </p>
            ) : active.bookingUncertain ? (
              <p role="alert">
                Booking unconfirmed. Check Registration and Appointments before retrying.
              </p>
            ) : (
              <>
                <p>
                  {bookingBusy
                    ? "Checking booking details…"
                    : "Booking in progress. Follow the receptionist’s prompts, or use staff assistance. No appointment has been booked yet."}
                </p>
                {mayBook && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={bookingBusy || staffBooking}
                    onClick={() => {
                      changeBooking({ step: "staff" });
                      audio.stopSpeech();
                      setStaffBooking(true);
                    }}
                  >
                    Book with staff
                  </Button>
                )}
              </>
            )}
          </div>
        )}
        {latest &&
          summary &&
          (latest.transferRequested ||
            latest.humanHandled ||
            latest.status === "callback" ||
            finished) && (
            <div
              className="rounded-md border border-primary/20 bg-accent/30 p-3 text-sm space-y-1"
              aria-label="Enquiry summary"
              role="region"
            >
              <p className="font-medium">Enquiry summary</p>
              {latest.status === "human" && (
                <p className="text-xs text-muted-foreground">
                  Staff handover · Previous conversation remains available below.
                </p>
              )}
              <p>
                {summary.topics.map((t) => topicLabels[t]).join(", ") || "No classified enquiry"}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.callerTurns} caller {summary.callerTurns === 1 ? "turn" : "turns"} ·{" "}
                {summary.languages.join(", ") || latest.language}
              </p>
              {latest.transferRequested && (
                <p className="text-xs text-muted-foreground">
                  {latest.humanHandled
                    ? "Staff accepted the simulated transfer."
                    : "Staff transfer requested."}
                </p>
              )}
            </div>
          )}
        <div ref={transcript} className="max-h-80 space-y-2 overflow-auto" aria-live="polite">
          {!latest?.messages.length && (
            <p className="text-sm text-muted-foreground">
              Start a test call and wait for the AI, then speak or type a fictional question.
            </p>
          )}
          {latest?.messages.map((message, i) => (
            <div
              key={i}
              className={
                "rounded-md border p-3 " + (message.speaker === "Caller" ? "bg-accent" : "")
              }
            >
              <p className="text-xs text-muted-foreground">
                {message.speaker} · {message.language}
              </p>
              <p className="break-words text-sm">{message.text}</p>
            </div>
          ))}
        </div>
      </SectionCard>
      {staffBooking && active && (
        <PortalPatientDialog
          workspace={{
            ...w,
            patients: [
              ...w.patients.filter((p) => !extraPatients.some((e) => e.id === p.id)),
              ...extraPatients,
            ],
          }}
          initialMode="booking"
          onClose={() => setStaffBooking(false)}
          refresh={() => {}}
          onPatientRegistered={(patient) =>
            setExtraPatients((previous) => [
              ...previous.filter((p) => p.id !== patient.id),
              patient,
            ])
          }
          onBooked={(appointmentId) => {
            changeBooking({ step: "done" });
            update((call) =>
              call.id === active.id
                ? { ...call, bookingRequested: true, bookingId: appointmentId }
                : call,
            );
          }}
        />
      )}
      {discard && (
        <ConfirmDialog
          open
          title="Discard this unsaved call?"
          description="Discard the browser session. Any saved appointment or registration remains in the organisation database."
          confirmLabel="Discard test"
          onConfirm={() => {
            clearHistory();
            resetBooking();
            setError("");
            setResolved(false);
          }}
          onOpenChange={setDiscard}
        />
      )}
    </div>
  );
}

function LinkedCallbackDialog({
  workspace: w,
  call,
  close,
  refresh,
}: Props & { call: SavedCall; close: () => void }) {
  const [search, setSearch] = useState("");
  const [patientId, setPatientId] = useState("");
  const [reason, setReason] = useState("Callback requested during browser test");
  const [preferredTime, setPreferredTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patient = w.patients.find((p) => p.id === patientId);
  const phone = normalizePatientPhone(patient?.phone ?? "");
  const patients = searchPatients(w.patients, search);
  async function submit() {
    if (busy || !patient || !phone || !reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await createPortalLinkedCallback({
        data: {
          organizationId: w.organization.id,
          callId: call.id,
          patientId,
          reason,
          preferredTime,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Callback request saved");
      if (!result.historyUpdated)
        toast.warning("Callback saved, but the call history outcome could not be updated.");
      close();
      refresh();
    } catch {
      setError("Callback save not confirmed. Check records or retry this request.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-auto">
        <DialogHeader>
          <DialogTitle>Create callback request</DialogTitle>
          <DialogDescription>
            Select the existing fictional patient. The request is saved for staff follow-up; no call
            is placed.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className={label}>
            Search patients
            <input
              className={field}
              disabled={busy}
              value={search}
              placeholder="Name, patient ID or phone"
              onChange={(e) => {
                setSearch(e.target.value);
                setPatientId("");
              }}
            />
          </label>
          <label className={label}>
            Patient
            <select
              className={field}
              value={patientId}
              disabled={busy}
              onChange={(e) => setPatientId(e.target.value)}
            >
              <option value="">Choose patient</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.recordNumber}
                </option>
              ))}
            </select>
          </label>
          {patient && (
            <p className="text-sm">
              {phone
                ? "Saved contact: " + phone
                : "No valid phone saved. Update this patient in Registration first."}
            </p>
          )}
          <label className={label}>
            Reason
            <input
              required
              className={field}
              maxLength={500}
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <label className={label}>
            Preferred time (optional)
            <input
              className={field}
              maxLength={120}
              value={preferredTime}
              disabled={busy}
              placeholder="e.g. weekday afternoon"
              onChange={(e) => setPreferredTime(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="w-full"
            disabled={busy || !phone || !patient || !reason.trim()}
          >
            {busy ? "Saving…" : "Save callback request"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PortalCallbacks({ workspace: w, refresh }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("open");
  const [shown, setShown] = useState(25);
  const [pending, setPending] = useState<{
    callback: Callback;
    status: "resolved" | "cancelled";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!w.organization.isFictional || !canManageCalls(w.role)) return null;
  const callbacks = w.callbacks.filter(
    (c) =>
      (filter === "all" ||
        (filter === "open" ? ["pending", "assigned"].includes(c.status) : c.status === filter)) &&
      [c.callerName, c.callerPhone, c.reason ?? ""].some((v) =>
        v.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  async function change() {
    if (!pending || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await updatePortalCallback({
        data: {
          organizationId: w.organization.id,
          callbackId: pending.callback.id,
          status: pending.status,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(
        pending.status === "resolved" ? "Callback marked resolved" : "Callback cancelled",
      );
      refresh();
    } catch {
      setError("Update not confirmed. Refresh records before retrying.");
    } finally {
      setPending(null);
      setBusy(false);
    }
  }
  return (
    <SectionCard
      title="Callback requests"
      description="Open work and the latest 50 requests. Contact patients separately."
      contentClassName="space-y-3"
    >
      {w.openCallbackTotal !== undefined && (
        <p className="text-sm" role="status">
          {w.openCallbackTotal} open · {callbacks.length} matching loaded requests
          {w.openCallbackTotal >
            w.callbacks.filter((c) => ["pending", "assigned"].includes(c.status)).length &&
            " · Partial list. Resolve older requests and refresh for more."}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          aria-label="Search callback requests"
          className={field}
          placeholder="Name, phone or reason"
          value={query}
          onChange={(e) => {
            setShown(25);
            setQuery(e.target.value);
          }}
        />
        <select
          aria-label="Callback status"
          className={field}
          value={filter}
          onChange={(e) => {
            setShown(25);
            setFilter(e.target.value);
          }}
        >
          <option value="open">Open</option>
          <option value="all">All statuses</option>
          <option value="resolved">Resolved</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!callbacks.length && (
        <p className="text-sm text-muted-foreground">No matching callback requests.</p>
      )}
      <ul className="divide-y text-sm">
        {callbacks.slice(0, shown).map((c) => (
          <li key={c.id} className="space-y-2 py-3">
            <div className="flex flex-wrap justify-between gap-2">
              <p className="font-medium">{c.callerName}</p>
              <StatusBadge status={humanize(c.status)} />
            </div>
            <p className="text-sm">{c.callerPhone}</p>
            {c.reason && <p className="text-muted-foreground">{c.reason}</p>}
            {c.preferredTime && <p className="text-xs text-muted-foreground">{c.preferredTime}</p>}
            {["pending", "assigned"].includes(c.status) && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setPending({ callback: c, status: "resolved" })}
                >
                  Mark resolved
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setPending({ callback: c, status: "cancelled" })}
                >
                  Cancel request
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {callbacks.length > shown && (
        <Button variant="outline" onClick={() => setShown((n) => n + 25)}>
          Show more callbacks ({callbacks.length - shown} remaining)
        </Button>
      )}
      {pending && (
        <ConfirmDialog
          open
          title={
            pending.status === "resolved" ? "Mark callback resolved?" : "Cancel callback request?"
          }
          description={
            pending.callback.callerName +
            " · " +
            (pending.status === "resolved"
              ? "Confirm the enquiry has been handled by staff."
              : "The request will remain in history as cancelled.")
          }
          confirmLabel={pending.status === "resolved" ? "Mark resolved" : "Cancel request"}
          onConfirm={change}
          onOpenChange={(open) => {
            if (!open && !busy) setPending(null);
          }}
        />
      )}
    </SectionCard>
  );
}
