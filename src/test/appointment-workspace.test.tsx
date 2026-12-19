import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  AppointmentBookingForm,
  AppointmentWorkspace,
} from "@/components/sections/AppointmentBooking";
import { DemoStoreProvider, useDemoStore } from "@/lib/demo-store";
import { defaultReceptionSettings } from "@/lib/receptionist";

vi.mock("@/lib/receptionist-store", () => ({
  useReception: () => ({ settings: defaultReceptionSettings }),
}));
vi.mock("@/components/layout/SectionLink", () => ({
  SectionLink: ({ children }: { children: ReactNode }) => <a href="#demo">{children}</a>,
}));
afterEach(cleanup);

function AppointmentSnapshot() {
  const { appointments } = useDemoStore();
  const a = appointments.find((item) => item.id === "APT-30120");
  return (
    <output data-testid="snapshot">{JSON.stringify({ total: appointments.length, a })}</output>
  );
}
function renderPage() {
  render(
    <DemoStoreProvider>
      <AppointmentWorkspace staff={false} />
      <AppointmentSnapshot />
    </DemoStoreProvider>,
  );
}
function appointmentCard(id: string) {
  const card = screen.getByText(id).closest("li");
  if (!card) throw new Error("Appointment card missing");
  return within(card);
}
function snapshot() {
  return JSON.parse(screen.getByTestId("snapshot").textContent ?? "{}");
}

describe("Appointment management workspace", () => {
  it("shows upcoming and historical bookings without an always-open form", () => {
    renderPage();
    expect(screen.queryByLabelText("Practitioner")).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Upcoming appointments" })).getByText("APT-30120"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Appointment history" })).getByText("APT-30090"),
    ).toBeInTheDocument();
    expect(
      appointmentCard("APT-30090").queryByRole("button", { name: "Reschedule" }),
    ).not.toBeInTheDocument();
  });
  it("opens new-booking form only when requested and adds a separate appointment", async () => {
    renderPage();
    const total = snapshot().total;
    fireEvent.click(screen.getByRole("button", { name: "Book new appointment" }));
    const form = within(await screen.findByRole("dialog"));
    fireEvent.change(form.getByLabelText("Available time"), { target: { value: "09:00" } });
    fireEvent.click(form.getByRole("button", { name: "Confirm demo appointment" }));
    await waitFor(() => expect(snapshot().total).toBe(total + 1));
    expect(snapshot().a.time).toBe("14:00");
    expect(screen.getByText("APT-30122")).toBeInTheDocument();
  });
  it("shares a booking made in the receptionist form with the patient and operations workspaces", async () => {
    const view = render(
      <DemoStoreProvider>
        <AppointmentBookingForm staff={false} profile={defaultReceptionSettings.profile} />
      </DemoStoreProvider>,
    );
    fireEvent.change(screen.getByLabelText("Available time"), { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm demo appointment" }));
    view.rerender(
      <DemoStoreProvider>
        <AppointmentWorkspace staff={false} />
      </DemoStoreProvider>,
    );
    expect(appointmentCard("APT-30122").getByText("Dr. Elena Marsh")).toBeInTheDocument();
    view.rerender(
      <DemoStoreProvider>
        <AppointmentWorkspace staff />
      </DemoStoreProvider>,
    );
    expect(appointmentCard("APT-30122").getByText("Amara Okafor · PT-20481")).toBeInTheDocument();
    fireEvent.click(appointmentCard("APT-30122").getByRole("button", { name: "Confirm" }));
    view.rerender(
      <DemoStoreProvider>
        <AppointmentWorkspace staff={false} />
      </DemoStoreProvider>,
    );
    await waitFor(() =>
      expect(appointmentCard("APT-30122").getByText("Confirmed")).toBeInTheDocument(),
    );
  });
  it("updates the original appointment only after explicit confirmation", async () => {
    renderPage();
    const before = snapshot();
    fireEvent.click(appointmentCard("APT-30120").getByRole("button", { name: "Reschedule" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Dr. Samuel Adeyemi")).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText("New time"), { target: { value: "13:30" } });
    expect(snapshot()).toEqual(before);
    fireEvent.click(dialog.getByRole("button", { name: "Confirm reschedule" }));
    await waitFor(() => expect(snapshot().a.time).toBe("13:30"));
    expect(snapshot().total).toBe(before.total);
    expect(snapshot().a.id).toBe(before.a.id);
    expect(snapshot().a.practitionerId).toBe(before.a.practitionerId);
  });
  it("keeps a booking when cancellation is declined and moves it to history only when confirmed", async () => {
    renderPage();
    fireEvent.click(
      appointmentCard("APT-30120").getByRole("button", { name: "Cancel appointment" }),
    );
    let dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Keep appointment" }));
    expect(snapshot().a.status).toBe("Scheduled");
    fireEvent.click(
      appointmentCard("APT-30120").getByRole("button", { name: "Cancel appointment" }),
    );
    dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Confirm cancellation" }));
    await waitFor(() => expect(snapshot().a.status).toBe("Cancelled"));
    expect(
      within(screen.getByRole("list", { name: "Appointment history" })).getByText("APT-30120"),
    ).toBeInTheDocument();
  });
});
