import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { DEMO_TODAY, initialAppointments, type Appointment, type AppointmentStatus } from "@/data/mock";
import { createDemoBooking, type BookingRequest, type BookingResult } from "./appointment-booking";
import { applyVisitAction, isBooked, type VisitAction } from "./visit-flow";
import type { ClinicProfile } from "./receptionist";

interface DemoStore {
  appointments: Appointment[];
  visitDate: string;
  setVisitDate: (date: string) => void;
  visitAction: (id: string, action: VisitAction) => void;
  bookAppointment: (request: BookingRequest, profile: ClinicProfile) => BookingResult;
  setAppointmentStatus: (id: string, status: AppointmentStatus) => void;
}

const DemoStoreContext = createContext<DemoStore | null>(null);

/** In-memory demo state shared by every workspace. Nothing is saved. */
export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);

  const current = useRef(appointments);
  const [visitDate, setVisitDate] = useState(DEMO_TODAY);
  const bookAppointment = useCallback((request: BookingRequest, profile: ClinicProfile): BookingResult => {
    const result = createDemoBooking(current.current, request, profile);
    if (result.ok) {
      current.current = [...current.current, result.appointment];
      setAppointments(current.current);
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
    () => ({ appointments, setAppointmentStatus, bookAppointment, visitDate, setVisitDate, visitAction }),
    [appointments, setAppointmentStatus, bookAppointment, visitDate, visitAction],
  );
  return <DemoStoreContext.Provider value={value}>{children}</DemoStoreContext.Provider>;
}

export function useDemoStore(): DemoStore {
  const store = useContext(DemoStoreContext);
  if (!store) throw new Error("useDemoStore must be used inside DemoStoreProvider");
  return store;
}
