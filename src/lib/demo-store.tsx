import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { DEMO_TODAY, initialAppointments, type Appointment, type AppointmentStatus } from "@/data/mock";
import { createDemoBooking, rescheduleDemoBooking, type RescheduleRequest, type BookingRequest, type BookingResult } from "./appointment-booking";
import { applyVisitAction, isBooked, type VisitAction } from "./visit-flow";
import { saveVisitNote, type VisitNote } from "./clinical";
import type { ClinicProfile } from "./receptionist";

interface DemoStore {
  appointments: Appointment[];
  visitNotes: Record<string, VisitNote>;
  saveNote: (id: string, clinicianNote: string, patientSummary: string, publish: boolean) => boolean;
  visitDate: string;
  setVisitDate: (date: string) => void;
  visitAction: (id: string, action: VisitAction) => void;
  bookAppointment: (request: BookingRequest, profile: ClinicProfile) => BookingResult;
  rescheduleAppointment: (id: string, request: RescheduleRequest, profile: ClinicProfile) => BookingResult;
  setAppointmentStatus: (id: string, status: AppointmentStatus) => void;
}

const DemoStoreContext = createContext<DemoStore | null>(null);

/** In-memory demo state shared by every workspace. Nothing is saved. */
export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);

  const current = useRef(appointments);
  const [visitNotes, setVisitNotes] = useState<Record<string, VisitNote>>({});
  const notesRef = useRef(visitNotes);
  const saveNote = useCallback((id: string, clinicianNote: string, patientSummary: string, publish: boolean) => {
    const next = saveVisitNote(current.current, notesRef.current, id, clinicianNote, patientSummary, publish);
    if (!next) return false;
    notesRef.current = next;
    setVisitNotes(next);
    return true;
  }, []);
  const [visitDate, setVisitDate] = useState(DEMO_TODAY);
  const bookAppointment = useCallback((request: BookingRequest, profile: ClinicProfile): BookingResult => {
    const result = createDemoBooking(current.current, request, profile);
    if (result.ok) {
      current.current = [...current.current, result.appointment];
      setAppointments(current.current);
    }
    return result;
  }, []);
  const rescheduleAppointment = useCallback((id: string, request: RescheduleRequest, profile: ClinicProfile): BookingResult => {
    const previous = current.current.find(a => a.id === id);
    const result = rescheduleDemoBooking(current.current, id, request, profile);
    if (result.ok) {
      current.current = current.current.map(a => a.id === id ? result.appointment : a);
      setAppointments(current.current);
      if (previous && previous.date !== DEMO_TODAY && !current.current.some(a => a.date === previous.date)) {
        setVisitDate(date => date === previous.date ? result.appointment.date : date);
      }
    }
    return result;
  }, []);
  const setAppointmentStatus = useCallback((id: string, status: AppointmentStatus) => {
    const existing = current.current.find(a => a.id === id);
    if (!existing || !isBooked(existing) || !["Confirmed", "Cancelled"].includes(status)) return;
    current.current = current.current.map((a) => (a.id === id ? { ...a, status } : a));
    setAppointments(current.current);
    toast(`${id} marked as ${status.toLowerCase()}`, {
      description: "Demo Mode: this change is not saved.",
    });
  }, []);

  const visitAction = useCallback((id: string, action: VisitAction) => {
    const result = applyVisitAction(current.current, id, action, visitDate);
    if (!result.ok) { toast.error(result.error); return; }
    current.current = result.appointments;
    setAppointments(current.current);
  }, [visitDate]);
  const value = useMemo(
    () => ({ appointments, visitNotes, saveNote, setAppointmentStatus, bookAppointment, rescheduleAppointment, visitDate, setVisitDate, visitAction }),
    [appointments, visitNotes, saveNote, setAppointmentStatus, bookAppointment, rescheduleAppointment, visitDate, visitAction],
  );
  return <DemoStoreContext.Provider value={value}>{children}</DemoStoreContext.Provider>;
}

export function useDemoStore(): DemoStore {
  const store = useContext(DemoStoreContext);
  if (!store) throw new Error("useDemoStore must be used inside DemoStoreProvider");
  return store;
}
