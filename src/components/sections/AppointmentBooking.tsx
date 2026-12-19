import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { AppointmentCard } from "@/components/shared/AppointmentCard";
import { SectionLink } from "@/components/layout/SectionLink";
import { DEMO_TODAY, patients, PERSONA_PATIENT_ID, practitionerName, type Appointment } from "@/data/mock";
import { availableBookingSlots, availableRescheduleSlots, bookingDates, bookablePractitioners, canRescheduleAppointment } from "@/lib/appointment-booking";
import { useDemoStore } from "@/lib/demo-store";
import { useReception } from "@/lib/receptionist-store";
import type { ClinicProfile } from "@/lib/receptionist";
import { formatDate } from "@/lib/format";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { isBooked } from "@/lib/visit-flow";

const field = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
export function AppointmentBookingForm({ profile, staff, onBooked }: {
  profile: ClinicProfile; staff: boolean; onBooked?: (appointment: Appointment) => void;
}) {
  const { appointments, bookAppointment } = useDemoStore();
  const [patientId, setPatientId] = useState(PERSONA_PATIENT_ID);
  const [practitionerId, setPractitionerId] = useState(bookablePractitioners[0]?.id ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notice, setNotice] = useState("");
  const dates = bookingDates(profile);
  const selectedDate = dates.includes(date) ? date : dates[0] ?? "";
  const slots = availableBookingSlots(appointments, profile, patientId, practitionerId, selectedDate);
  const selectedTime = slots.includes(time) ? time : "";
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    if (!selectedTime) return;
    const result = bookAppointment({patientId, practitionerId, date:selectedDate, time:selectedTime}, profile);
    if (!result.ok) { setNotice(result.error); return; }
    setNotice(`Demo appointment ${result.appointment.id} scheduled for ${formatDate(result.appointment.date)} at ${result.appointment.time}.`);
    setTime("");
    onBooked?.(result.appointment);
  }}>
    <p className="text-xs text-muted-foreground">Fictional consultations only. Slots represent 30-minute demo availability over the next 14 days after the fixed demo date. Confirming creates an in-memory appointment, not a real booking.</p>
    {staff && <label className="block space-y-1 text-sm font-medium">Fictional patient<select className={field} value={patientId} onChange={e => {setPatientId(e.target.value); setTime("");}}>{patients.map(p => <option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}</select></label>}
    <label className="block space-y-1 text-sm font-medium">Practitioner<select className={field} value={practitionerId} onChange={e => {setPractitionerId(e.target.value); setTime("");}}>{bookablePractitioners.map(p => <option key={p.id} value={p.id}>{p.name} · {p.department}</option>)}</select></label>
    <label className="block space-y-1 text-sm font-medium">Date<select className={field} value={selectedDate} onChange={e => {setDate(e.target.value); setTime("");}}>{dates.map(d => <option key={d} value={d}>{formatDate(d)}</option>)}</select></label>
    <label className="block space-y-1 text-sm font-medium">Available time<select className={field} value={selectedTime} onChange={e => setTime(e.target.value)}><option value="">{slots.length ? "Choose a time" : "No available consultation slots"}</option>{slots.map(slot => <option key={slot}>{slot}</option>)}</select></label>
    <Button type="submit" disabled={!selectedTime}>Confirm demo appointment</Button>
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  </form>;
}

function RescheduleDialog({ appointment, profile, onSaved }: {
  appointment: Appointment; profile: ClinicProfile; onSaved: (appointment: Appointment) => void;
}) {
  const { appointments, rescheduleAppointment } = useDemoStore();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(appointment.date);
  const [time, setTime] = useState("");
  const [notice, setNotice] = useState("");
  const dates = bookingDates(profile);
  const selectedDate = dates.includes(date) ? date : dates[0] ?? "";
  const slots = availableRescheduleSlots(appointments, profile, appointment.id, selectedDate);
  const selectedTime = slots.includes(time) ? time : "";
  return <Dialog open={open} onOpenChange={next => {
    setOpen(next);
    if (next) { setDate(appointment.date); setTime(""); setNotice(""); }
  }}>
    <DialogTrigger asChild><Button size="sm" variant="outline">Reschedule</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Reschedule appointment</DialogTitle>
        <DialogDescription>Change the date or time for the same practitioner. Your existing booking stays unchanged until you confirm.</DialogDescription>
      </DialogHeader>
      <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-1">
        <p className="font-medium">{practitionerName(appointment.practitionerId)}</p>
        <p>{appointment.type}</p>
        <p className="text-muted-foreground">Current: {formatDate(appointment.date)} · {appointment.time} · {appointment.id}</p>
      </div>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        if (!selectedTime) return;
        const result = rescheduleAppointment(appointment.id, { date: selectedDate, time: selectedTime }, profile);
        if (!result.ok) { setNotice(result.error); return; }
        onSaved(result.appointment);
        setOpen(false);
      }}>
        <label className="block space-y-1 text-sm font-medium">New date<select className={field} value={selectedDate} onChange={e => { setDate(e.target.value); setTime(""); setNotice(""); }}>{dates.map(d => <option key={d} value={d}>{formatDate(d)}</option>)}</select></label>
        <label className="block space-y-1 text-sm font-medium">New time<select className={field} value={selectedTime} onChange={e => setTime(e.target.value)}><option value="">{slots.length ? "Choose a new time" : "No other available slots"}</option>{slots.map(slot => <option key={slot}>{slot}</option>)}</select></label>
        <p className="text-xs text-muted-foreground">The rescheduled demo appointment will need confirmation and registration again.</p>
        {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
        <DialogFooter><DialogClose asChild><Button type="button" variant="outline">Keep current appointment</Button></DialogClose><Button type="submit" disabled={!selectedTime}>Confirm reschedule</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function CancelDialog({ appointment, onCancelled }: { appointment: Appointment; onCancelled: () => void }) {
  const { setAppointmentStatus } = useDemoStore();
  return <Dialog>
    <DialogTrigger asChild><Button size="sm" variant="outline">Cancel appointment</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Cancel this appointment?</DialogTitle>
        <DialogDescription>{appointment.type} with {practitionerName(appointment.practitionerId)} on {formatDate(appointment.date)} at {appointment.time}. The demo booking will remain in your history.</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose asChild><Button variant="outline">Keep appointment</Button></DialogClose>
        <DialogClose asChild><Button variant="destructive" onClick={() => { setAppointmentStatus(appointment.id, "Cancelled"); onCancelled(); }}>Confirm cancellation</Button></DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function AppointmentWorkspace({ staff }: { staff: boolean }) {
  const { appointments, setAppointmentStatus } = useDemoStore();
  const { settings } = useReception();
  const [bookOpen, setBookOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const visible = appointments.filter(a => staff || a.patientId === PERSONA_PATIENT_ID);
  const isCurrent = (a: Appointment) => a.date >= DEMO_TODAY && !["Completed", "Cancelled", "No-show"].includes(a.status);
  const order = (a: Appointment, b: Appointment) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`);
  const upcoming = visible.filter(isCurrent).sort(order);
  const previous = visible.filter(a => !isCurrent(a)).sort((a, b) => order(b, a));
  return <>
    <PageHeader title="Appointments" description={staff ? "Manage appointments across fictional patients." : "View your appointments and manage upcoming visits."} actions={
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogTrigger asChild><Button><CalendarPlus aria-hidden="true"/>Book new appointment</Button></DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Book a consultation</DialogTitle><DialogDescription>Select a practitioner and an available time to create a new demo booking.</DialogDescription></DialogHeader>
          <AppointmentBookingForm profile={settings.profile} staff={staff} onBooked={a => {
            setNotice(`Appointment ${a.id} booked for ${formatDate(a.date)} at ${a.time}.`);
            setBookOpen(false);
          }}/>
        </DialogContent>
      </Dialog>
    }/>
    <p className="mb-4 text-xs text-muted-foreground">Fictional demo appointments. Changes are shared between workspaces in this tab and reset on refresh.</p>
    {notice && <p role="status" className="mb-4 rounded-lg border bg-accent/40 p-3 text-sm">{notice}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <SectionCard title="Upcoming and active appointments" contentClassName="space-y-3">
        {!upcoming.length && <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No upcoming appointments. Select Book new appointment to schedule a visit.</p>}
        <ul className="space-y-3" aria-label="Upcoming appointments">
          {upcoming.map(a => <li key={a.id}>
            <AppointmentCard appointment={a} perspective={staff ? "staff" : "patient"} showPractitioner={staff} actions={isBooked(a) ? <>
              {staff && a.status === "Scheduled" && <Button size="sm" variant="outline" onClick={() => { setAppointmentStatus(a.id, "Confirmed"); setNotice(`Appointment ${a.id} confirmed.`); }}>Confirm</Button>}
              {canRescheduleAppointment(a) ? <RescheduleDialog appointment={a} profile={settings.profile} onSaved={updated => setNotice(`Appointment ${updated.id} rescheduled to ${formatDate(updated.date)} at ${updated.time}.`)}/> : <span className="self-center text-xs text-muted-foreground">Contact reception to change this visit.</span>}
              <CancelDialog appointment={a} onCancelled={() => setNotice(`Appointment ${a.id} cancelled.`)}/>
            </> : !staff ? <Button size="sm" variant="outline" asChild><SectionLink workspace="patient" section="visit-status">View visit status</SectionLink></Button> : undefined}/>
          </li>)}
        </ul>
      </SectionCard>
      <SectionCard title="Appointment history" contentClassName="space-y-3">
        {!previous.length && <p className="text-sm text-muted-foreground">No previous appointments.</p>}
        <ul className="space-y-3" aria-label="Appointment history">
          {previous.map(a => <li key={a.id}><AppointmentCard appointment={a} perspective={staff ? "staff" : "patient"} showPractitioner={staff}/></li>)}
        </ul>
      </SectionCard>
    </div>
    <div className="mt-4"><Button asChild variant="outline"><SectionLink workspace={staff ? "operations" : "patient"} section={staff ? "call-centre" : "voice-receptionist"}>Open voice receptionist</SectionLink></Button></div>
  </>;
}
