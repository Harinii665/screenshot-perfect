import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { initialAppointments, type Appointment, type AppointmentStatus } from "@/data/mock";

interface DemoStore {
  appointments: Appointment[];
  setAppointmentStatus: (id: string, status: AppointmentStatus) => void;
}

const DemoStoreContext = createContext<DemoStore | null>(null);

/** In-memory demo state shared by every workspace. Nothing is saved. */
export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);

  const setAppointmentStatus = useCallback((id: string, status: AppointmentStatus) => {
    setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
    toast(`${id} marked as ${status.toLowerCase()}`, {
      description: "Demo Mode: this change is not saved.",
    });
  }, []);

  const value = useMemo(
    () => ({ appointments, setAppointmentStatus }),
    [appointments, setAppointmentStatus],
  );
  return <DemoStoreContext.Provider value={value}>{children}</DemoStoreContext.Provider>;
}

export function useDemoStore(): DemoStore {
  const store = useContext(DemoStoreContext);
  if (!store) throw new Error("useDemoStore must be used inside DemoStoreProvider");
  return store;
}
