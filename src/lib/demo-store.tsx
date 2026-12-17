import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { initialAppointments, type Appointment, type AppointmentStatus } from "@/data/mock";
import { createDemoBooking, type BookingRequest, type BookingResult } from "./appointment-booking";
import type { ClinicProfile } from "./receptionist";

interface DemoStore {
  appointments: Appointment[];
  bookAppointment: (request: BookingRequest, profile: ClinicProfile) => BookingResult;
  setAppointmentStatus: (id: string, status: AppointmentStatus) => void;
}

const DemoStoreContext = createContext<DemoStore | null>(null);

/** In-memory demo state shared by every workspace. Nothing is saved. */
export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);

  const current = useRef(appointments);
  const bookAppointment = useCallback((request: BookingRequest, profile: ClinicProfile): BookingResult => {
    const result = createDemoBooking(current.current, request, profile);
    if (result.ok) {
      current.current = [...current.current, result.appointment];
      setAppointments(current.current);
    }
    return result;
  }, []);
  const setAppointmentStatus = useCallback((id: string, status: AppointmentStatus) => {
    current.current = current.current.map((a) => (a.id === id ? { ...a, status } : a));
    setAppointments(current.current);
    toast(`${id} marked as ${status.toLowerCase()}`, {
      description: "Demo Mode: this change is not saved.",
    });
  }, []);

  const value = useMemo(
    () => ({ appointments, setAppointmentStatus, bookAppointment }),
    [appointments, setAppointmentStatus, bookAppointment],
  );
  return <DemoStoreContext.Provider value={value}>{children}</DemoStoreContext.Provider>;
}

export function useDemoStore(): DemoStore {
  const store = useContext(DemoStoreContext);
  if (!store) throw new Error("useDemoStore must be used inside DemoStoreProvider");
  return store;
}
