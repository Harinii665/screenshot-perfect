import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { AppointmentCard } from "@/components/shared/AppointmentCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SectionLink } from "@/components/layout/SectionLink";
import { DEMO_TODAY, patients, practitioners, PERSONA_PATIENT_ID, PERSONA_PRACTITIONER_ID, practitionerName, type Appointment } from "@/data/mock";
import { useDemoStore } from "@/lib/demo-store";
import { isBooked, isQueued, queueFor, queuePosition } from "@/lib/visit-flow";
import { formatDate } from "@/lib/format";

function DemoNotice() {
  return <p className="mb-4 rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">Fictional visit workflow. Changes are shared across demo workspaces in this tab and reset on refresh. No real registration or patient data is collected.</p>;
}
function VisitDate() {
  const { appointments, visitDate, setVisitDate } = useDemoStore();
  const dates = [...new Set([DEMO_TODAY, ...appointments.map(a => a.date).filter(date => date >= DEMO_TODAY)])].sort();
  return <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Simulated visit date
    <select className="rounded-md border bg-background p-2" value={visitDate} onChange={e => setVisitDate(e.target.value)}>
      {dates.map(date => <option key={date} value={date}>{formatDate(date)}</option>)}
    </select>
  </label>;
}
function Empty({ children }: { children: string }) {
  return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{children}</p>;
}
function RegistrationDetails({appointment}: {appointment: Appointment}) {
  const patient = patients.find(p => p.id === appointment.patientId);
  return <div className="mb-3 rounded-md bg-muted/40 p-3 text-sm">
    <p className="font-medium">{patient?.name} · {appointment.patientId}</p>
    <p className="text-muted-foreground">Fictional contact: {patient?.phone} · {patient?.email}</p>
    <p className="mt-2">Pre-registration: <StatusBadge status={appointment.preRegistration ?? "Not submitted"}/></p>
  </div>;
}
export function VisitRegistration({staff}: {staff: boolean}) {
  const {appointments, visitAction} = useDemoStore();
  const visible = appointments.filter(a => isBooked(a) && (staff || a.patientId === PERSONA_PATIENT_ID));
  return <>
    <PageHeader title={staff ? "Registration" : "Digital registration"} description={staff ? "Review fictional patient details before arrival." : "Confirm your fictional details for an upcoming consultation."}/>
    <DemoNotice/>
    <SectionCard title={staff ? "Appointment registrations" : "Your upcoming registrations"} contentClassName="space-y-4">
      {!visible.length && <Empty>No upcoming appointments requiring registration.</Empty>}
      {visible.map(a => <div key={a.id}>
        <RegistrationDetails appointment={a}/>
        <AppointmentCard appointment={a} perspective={staff ? "staff" : "patient"} actions={
          staff ? a.preRegistration !== "Reviewed" && <Button size="sm" onClick={() => visitAction(a.id,"review-registration")}>{a.preRegistration === "Submitted" ? "Review and approve" : "Verify at reception"}</Button>
            : !a.preRegistration && <Button size="sm" onClick={() => visitAction(a.id,"submit-registration")}>Confirm fictional details</Button>
        }/>
      </div>)}
    </SectionCard>
    <div className="mt-4"><Button asChild variant="outline"><SectionLink workspace={staff ? "operations" : "patient"} section={staff ? "check-in" : "visit-status"}>{staff ? "Open check-in" : "View visit status"}</SectionLink></Button></div>
  </>;
}
export function CheckInScreen() {
  const {appointments, visitDate, visitAction} = useDemoStore();
  const upcoming = appointments.filter(a => a.date === visitDate && isBooked(a));
  return <>
    <PageHeader title="Patient check-in" description="Mark arrivals and issue a queue token." actions={<VisitDate/>}/>
    <DemoNotice/>
    <SectionCard title="Awaiting arrival" contentClassName="space-y-3">
      {!upcoming.length && <Empty>No scheduled or confirmed visits on this simulated date.</Empty>}
      {upcoming.map(a => <AppointmentCard key={a.id} appointment={a} perspective="staff" actions={<>
        <StatusBadge status={a.preRegistration ?? "Registration required"}/>
        <Button size="sm" disabled={a.preRegistration !== "Reviewed"} onClick={() => visitAction(a.id,"check-in")}>Check in and issue token</Button>
        {a.preRegistration !== "Reviewed" && <Button asChild variant="outline" size="sm"><SectionLink workspace="operations" section="registration">Review registration</SectionLink></Button>}
      </>}/>)}
    </SectionCard>
    <div className="mt-4"><Button asChild><SectionLink workspace="operations" section="queue-centre">Open queue centre</SectionLink></Button></div>
  </>;
}
export function PatientVisitStatus() {
  const {appointments, visitDate} = useDemoStore();
  const visible = appointments.filter(a => a.patientId === PERSONA_PATIENT_ID && a.date === visitDate);
  return <>
    <PageHeader title="Visit status" description="Follow your registration, arrival and consultation." actions={<VisitDate/>}/>
    <DemoNotice/>
    <SectionCard title="Your visits" contentClassName="space-y-4">
      {!visible.length && <Empty>You have no appointments on this simulated visit date.</Empty>}
      {visible.map(a => <div key={a.id}>
        <AppointmentCard appointment={a}/>
        <div className="rounded-b-lg border-x border-b p-3 text-sm space-y-2">
          {isBooked(a) && <p>Registration: <StatusBadge status={a.preRegistration ?? "Not submitted"}/></p>}
          {a.queueToken && <p>Queue token: <span className="font-mono text-xl font-semibold text-primary">{a.queueToken}</span></p>}
          {isQueued(a) && <p role="status">Waiting position for {practitionerName(a.practitionerId)}: <strong>{queuePosition(appointments,a)}</strong>. Wait time is not estimated.</p>}
          {a.status === "In consultation" && <p role="status">Your consultation is in progress.</p>}
          {a.status === "Completed" && <p role="status">Your visit is complete.</p>}
        </div>
      </div>)}
    </SectionCard>
    <div className="mt-4"><Button asChild variant="outline"><SectionLink workspace="patient" section="digital-registration">Open registration</SectionLink></Button></div>
  </>;
}
export function QueueScreen({clinical}: {clinical: boolean}) {
  const {appointments, visitDate, visitAction} = useDemoStore();
  const doctors = practitioners.filter(p => !clinical || p.id === PERSONA_PRACTITIONER_ID);
  const day = appointments.filter(a => a.date === visitDate);
  return <>
    <PageHeader title={clinical ? "Consultations" : "Queue centre"} description={clinical ? "Call your next patient and complete the visit." : "Monitor arrivals and waiting patients by practitioner."} actions={<VisitDate/>}/>
    <DemoNotice/>
    <div className="grid gap-4 lg:grid-cols-2">
      {doctors.map(p => {
        const active = day.find(a => a.practitionerId === p.id && a.status === "In consultation");
        const queue = queueFor(appointments,visitDate,p.id);
        return <SectionCard key={p.id} title={p.name} description={`${p.department} · ${queue.length} waiting`} contentClassName="space-y-3">
          {active && <AppointmentCard appointment={active} perspective="staff" actions={clinical && <><Button size="sm" asChild variant="outline"><SectionLink workspace="clinical" section="ai-patient-summaries">Review patient context</SectionLink></Button><Button size="sm" asChild variant="outline"><SectionLink workspace="clinical" section="documentation">Document visit</SectionLink></Button><Button size="sm" onClick={() => visitAction(active.id,"complete")}>Complete consultation</Button></>}/>}
          {!queue.length && !active && <Empty>No active visits for this practitioner.</Empty>}
          {queue.map((a,index) => <div key={a.id}>
            <p className="mb-1 text-sm font-medium">Position {index+1} · Token {a.queueToken ?? "—"}</p>
            <AppointmentCard appointment={a} perspective="staff" actions={clinical && index === 0 && <Button size="sm" disabled={!!active} onClick={() => visitAction(a.id,"start-consultation")}>Call next patient</Button>}/>
          </div>)}
        </SectionCard>;
      })}
    </div>
    {clinical && <div className="mt-4"><Button asChild variant="outline"><SectionLink workspace="clinical" section="documentation">Open documentation for completed visits</SectionLink></Button></div>}
  </>;
}
export function ClinicalSchedule() {
  const {appointments,visitDate} = useDemoStore();
  const visible = appointments.filter(a => a.date === visitDate && a.practitionerId === PERSONA_PRACTITIONER_ID);
  return <>
    <PageHeader title="Clinic schedule" description={practitionerName(PERSONA_PRACTITIONER_ID)} actions={<VisitDate/>}/>
    <DemoNotice/>
    <SectionCard title="Scheduled visits" contentClassName="space-y-3">
      {!visible.length && <Empty>No consultations on this date.</Empty>}
      {visible.map(a => <AppointmentCard key={a.id} appointment={a} perspective="staff"/>)}
    </SectionCard>
    <div className="mt-4"><Button asChild><SectionLink workspace="clinical" section="consultations">Open consultation queue</SectionLink></Button></div>
  </>;
}
export function PatientFlowAnalytics() {
  const {appointments,visitDate} = useDemoStore();
  const day = appointments.filter(a => a.date === visitDate);
  const totals = [
    ["Appointments",day.length],
    ["Awaiting arrival",day.filter(isBooked).length],
    ["Waiting",day.filter(isQueued).length],
    ["In consultation",day.filter(a => a.status === "In consultation").length],
    ["Completed",day.filter(a => a.status === "Completed").length],
    ["Cancelled / no-show",day.filter(a => ["Cancelled","No-show"].includes(a.status)).length],
  ] as const;
  return <>
    <PageHeader title="Patient flow analytics" description="Aggregate counts from the current fictional visit state." actions={<VisitDate/>}/>
    <DemoNotice/>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {totals.map(([label,value]) => <SectionCard key={label} title={label}><p className="text-3xl font-semibold tabular-nums">{value}</p></SectionCard>)}
    </div>
  </>;
}
