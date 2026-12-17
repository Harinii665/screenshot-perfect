import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { AppointmentCard } from "@/components/shared/AppointmentCard";
import { SectionLink } from "@/components/layout/SectionLink";
import { patients, PERSONA_PATIENT_ID, type Appointment } from "@/data/mock";
import { availableBookingSlots, bookingDates, bookablePractitioners } from "@/lib/appointment-booking";
import { useDemoStore } from "@/lib/demo-store";
import { useReception } from "@/lib/receptionist-store";
import type { ClinicProfile } from "@/lib/receptionist";
import { formatDate } from "@/lib/format";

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

export function AppointmentWorkspace({staff}: {staff: boolean}) {
  const { appointments, setAppointmentStatus } = useDemoStore();
  const { settings } = useReception();
  const visible = appointments.filter(a => staff || a.patientId === PERSONA_PATIENT_ID).sort((a,b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  return <>
    <PageHeader title="Appointments" description="Book and review fictional appointments shared across the demo workspaces." />
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionCard title="Book a consultation"><AppointmentBookingForm profile={settings.profile} staff={staff}/></SectionCard>
      <SectionCard title={staff ? "All demo appointments" : "Your demo appointments"} contentClassName="space-y-3">
        {visible.map(a => <AppointmentCard key={a.id} appointment={a} perspective={staff ? "staff" : "patient"} actions={
          a.status === "Scheduled" || a.status === "Confirmed" ? <>
            {staff && a.status === "Scheduled" && <Button size="sm" variant="outline" onClick={() => setAppointmentStatus(a.id, "Confirmed")}>Confirm</Button>}
            <Button size="sm" variant="outline" onClick={() => setAppointmentStatus(a.id, "Cancelled")}>Cancel demo booking</Button>
          </> : undefined
        }/>)}
      </SectionCard>
    </div>
    <div className="mt-4"><Button asChild variant="outline"><SectionLink workspace={staff ? "operations" : "patient"} section={staff ? "call-centre" : "voice-receptionist"}>Open voice receptionist</SectionLink></Button></div>
  </>;
}
