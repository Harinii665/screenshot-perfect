import { callLabel, type Activity } from "@/lib/activity7";
import { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { PortalPatientDialog } from "@/components/shared/PortalPatientDialog";
import type { PortalWorkspace as W } from "@/lib/portal-types";
import { clinicDate } from "@/lib/portal-appointments";
import { planReminder, type Plan } from "@/lib/continuity";
import { FOLLOW_UP_TYPE } from "@/lib/portal-followups";
import { toast } from "sonner";

import { field, useCare, useAction } from "@/lib/use-continuity";
type Props = { w: W; refresh: () => void };
function stamp(s: string, w: W) {
  return new Date(s).toLocaleString("en-IN", {
    timeZone: w.clinic?.timezone ?? "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}
export function Recommend({ w, id }: { w: W; id: string }) {
  const [date, set] = useState("");
  const { run, pending, message } = useAction(w);
  const plans = useCare<Plan[]>(w, "returns");
  const existing = plans.data?.find((p) => p.id === id);
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Return visit recommendation</h3>
      {existing && (
        <p>
          {existing.date} · {existing.state}
        </p>
      )}
      {!existing?.booked && (
        <>
          <p className="text-sm">
            Choose the date agreed with the patient. This creates a portal reminder. The patient or
            reception chooses a time.
          </p>
          <label>
            Recommended date{" "}
            <input
              type="date"
              className={field}
              min={clinicDate(new Date(), w.clinic?.timezone ?? "Asia/Kolkata")}
              value={date}
              onChange={(e) => set(e.target.value)}
            />
          </label>{" "}
          <Button
            disabled={!date || pending || !plans.data}
            onClick={() =>
              run("recommend", { id, date }, () => {
                toast.success("Recommendation saved");
                plans.reload();
              })
            }
          >
            Save recommendation
          </Button>
        </>
      )}
      <p role="status">{message || plans.error}</p>
    </section>
  );
}
export function Returns({ w, refresh, reminders = false }: { reminders?: boolean } & Props) {
  const { data, error, reload } = useCare<Plan[]>(w, "returns");
  const { run, pending, message } = useAction(w);
  const [chosen, pick] = useState<Plan>();
  const plans = (data ?? []).filter((p) => !reminders || planReminder(p));
  if (!plans.length && !error) return null;
  const change = () => {
    reload();
    refresh();
  };
  return (
    <SectionCard title={reminders ? "Return visit reminders" : "Doctor recommendations"}>
      {plans.map((p) => (
        <article className="space-y-2 border-b py-3 text-sm" key={p.id}>
          <p className="font-medium">
            {p.name} · {p.doctor} ·{" "}
            <strong className={p.state === "Overdue" ? "text-destructive" : ""}>{p.state}</strong>
          </p>
          <p>
            Recommended for {p.date}
            {p.start ? " · Booked for " + stamp(p.start, w) : ""}
          </p>
          {p.booked && p.state === "Overdue" && (
            <p>Visit time has passed. Check attendance with reception.</p>
          )}
          {!p.booked && w.role !== "doctor" && (
            <>
              {p.existing.map((a) => (
                <div key={a.id}>
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm("Use this existing visit for the recommended follow-up?"))
                        void run("attach", { id: p.id, target: a.id }, change);
                    }}
                  >
                    Link existing visit · {stamp(a.start, w)}
                  </Button>
                </div>
              ))}
              <Button
                disabled={pending || !w.patients.some((a) => a.id === p.patient)}
                onClick={() => pick(p)}
              >
                Choose a follow-up time
              </Button>
            </>
          )}
        </article>
      ))}
      {(error || message) && <p role="status">{error || message}</p>}
      {chosen && (
        <PortalPatientDialog
          workspace={w}
          initialMode="booking"
          fixedType={FOLLOW_UP_TYPE}
          initialPatientId={chosen.patient}
          plan={chosen}
          onClose={() => pick(undefined)}
          refresh={change}
        />
      )}
    </SectionCard>
  );
}
export function Entry({ w, refresh }: Props) {
  const [code, set] = useState("");
  const [url, link] = useState("");
  const { run, message, pending } = useAction(w);
  const tz = w.clinic?.timezone ?? "Asia/Kolkata";
  const today = clinicDate(new Date(), tz);
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("arrival");
    if (value && /^[0-9a-f-]{36}$/.test(value)) {
      set(value);
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }, []);
  useEffect(() => {
    if (!url) return;
    {
      const t = setTimeout(() => link(""), 300000);
      return () => clearTimeout(t);
    }
  }, [url]);
  if (w.role === "operations_staff")
    return (
      <SectionCard title="Entrance QR">
        <p className="mb-3 text-sm">
          Show this code to arriving patients for five minutes. Generating another replaces the
          current code.
        </p>
        <Button
          disabled={pending}
          onClick={() =>
            run<string>("display", {}, (value) =>
              link(location.origin + "/portal?section=visit-status#arrival=" + value),
            )
          }
        >
          Generate check-in QR
        </Button>
        {url && (
          <div className="my-3 w-fit rounded-lg bg-white p-4">
            <QRCodeSVG value={url} size={200} marginSize={4} />
            <p className="text-xs text-black">{url.split("=").pop()}</p>
          </div>
        )}
        {message}
      </SectionCard>
    );
  const visits = w.appointments.filter(
    (a) =>
      ["scheduled", "confirmed"].includes(a.status) &&
      clinicDate(new Date(a.startsAt), tz) === today,
  );
  if (!visits.length) return null;
  return (
    <SectionCard title="Check in at the clinic">
      <p className="text-sm">
        Scan the entrance QR with your phone while signed in, or paste the code below. Reception can
        also check you in. Registration must be complete.
      </p>
      <input
        aria-label="Entrance code"
        className={field + " my-2 w-full"}
        value={code}
        onChange={(e) => set(e.target.value.trim())}
      />
      {visits.map((a) => (
        <div key={a.id}>
          <Button
            disabled={pending || !code}
            onClick={() =>
              run<string>("arrive", { id: a.id, code }, (token) => {
                toast.success("Checked in · " + token);
                set("");
                refresh();
              })
            }
          >
            Check in · {a.practitionerName} · {stamp(a.startsAt, w)}
          </Button>
        </div>
      ))}
      {message && <p role="alert">{message} Check the entrance code or ask reception.</p>}
    </SectionCard>
  );
}
export function CallbackContact({ w, id, done }: { w: W; id: string; done: () => void }) {
  const { run, pending, message } = useAction(w);
  const [consent, agree] = useState(false);
  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium text-primary">
        Call back · save a request
      </summary>
      <form
        className="my-3 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!consent) return;
          const form = new FormData(e.currentTarget);
          void run(
            "request7",
            { id, consent, name: form.get("name"), phone: form.get("phone") },
            () => {
              toast.success("Callback queued for staff");
              done();
            },
          );
        }}
      >
        <p>Fictional contacts only. This queues a manual callback and does not dial a number.</p>
        <label>
          <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} />{" "}
          Caller agreed to save their name and number for this callback.
        </label>
        {consent && (
          <>
            <label>
              Caller name{" "}
              <input className={field} name="name" required maxLength={120} autoComplete="off" />
            </label>
            <label>
              Phone{" "}
              <input
                className={field}
                type="tel"
                name="phone"
                required
                maxLength={40}
                autoComplete="off"
                placeholder="10 digits or +country code"
              />
            </label>
            <Button disabled={pending}>Save callback request</Button>
          </>
        )}
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
export function Inbox({ w, refresh }: Props) {
  const { data, error, reload } = useCare<
    { id: string; at: string; category: string; status: string; language: string; notes: string }[]
  >(w, "inbox");
  const { run, pending, message } = useAction(w);
  if (!data?.length && !error) return null;
  return (
    <SectionCard title="After-hours enquiries to review">
      <p className="text-sm">
        Check callback requests in Call Centre. Verify contact details before calling. No transcript
        is retained.
      </p>
      {data?.map((a) => (
        <div key={a.id} className="space-y-2 border-b py-3 text-sm">
          <p>
            {stamp(a.at, w)} · {a.language} · {a.category} ·{" "}
            <strong>{callLabel(a.category, a.status, null, a.notes) || "Needs review"}</strong>
          </p>
          <p>
            {a.category === "booking"
              ? "After-hours booking enquiry. Verify the appointment list before offering a slot."
              : a.status === "missed"
                ? "Missed after-hours call. Check for an existing request before following up."
                : a.category === "hours"
                  ? "Caller asked about opening hours. Confirm the clinic schedule."
                  : "After-hours enquiry awaiting a staff response."}
          </p>
          <CallbackContact
            w={w}
            id={a.id}
            done={() => {
              reload();
              refresh();
            }}
          />
          <p>{a.notes?.split(" · ").slice(1).join(" · ")}</p>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Close this review task?"))
                void run("resolve", { id: a.id }, reload);
            }}
          >
            Mark reviewed
          </Button>
        </div>
      ))}
      {error || message}
    </SectionCard>
  );
}
export function Insights({ w }: { w: W }) {
  const { data: m, error } = useCare<Activity>(w, "analytics7");
  return (
    <SectionCard title="Clinic outcomes · all recorded dates">
      {m ? (
        <div className="grid gap-4 text-sm md:grid-cols-2">
          <p>
            Missed simulated calls · {m.missed} of {m.calls} saved
          </p>
          <p>
            Browser booking enquiries converted during the call · {m.bookings} of {m.enquiries}{" "}
            {m.enquiries ? "(" + Math.round((100 * m.bookings) / m.enquiries) + "%)" : ""}
          </p>
          <p>
            Mean check-in to consultation ·{" "}
            {m.wait == null
              ? "No measured visits"
              : m.wait + " minutes across " + m.measured + " visits"}
          </p>
          <p>
            Patients with repeat completed visits · {m.returning} of {m.seen} patients seen
          </p>
          <p>
            Wait tracking begins with new check-ins. {m.browser} of {m.calls} calls are browser
            simulations.
          </p>
        </div>
      ) : (
        error
      )}
    </SectionCard>
  );
}
