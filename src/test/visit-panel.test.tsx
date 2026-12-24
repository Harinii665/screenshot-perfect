import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MoveVisit, VisitPanel } from "@/components/sections/VisitPanel";
import { ReceptionControl } from "@/components/sections/PortalAdminControls";
import { portalVisitAction, changePortalAdmin } from "@/lib/portal.functions";
import type { PortalWorkspace } from "@/lib/portal-types";
import { clinicDate, calendarDayPlus } from "@/lib/portal-appointments";
vi.mock("@/lib/portal.functions", () => ({
  portalVisitAction: vi.fn(),
  changePortalAdmin: vi.fn(),
  getPortalAvailability: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});
const start = new Date(Date.now() + 86400000).toISOString();
const visit = {
  id: "20000000-0000-4000-8000-000000000002",
  patientId: "p",
  patientName: "Test",
  practitionerId: "d",
  practitionerName: "Dr Test",
  startsAt: start,
  status: "confirmed",
  location: "A",
  type: "Test",
};
const w = {
  organization: { id: "10000000-0000-4000-8000-000000000001", isFictional: true, name: "Demo" },
  role: "patient",
  clinic: {
    name: "Demo",
    timezone: "Asia/Kolkata",
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    opensAt: "09:00",
    closesAt: "11:00",
    languages: ["English", "Telugu"],
    version: start,
    reception: {
      mode: "hybrid",
      defaultLanguage: "English",
      timeout: 25,
      greetings: {},
      overflow: true,
      handover: true,
      afterHours: true,
      languageSwitch: true,
      callback: true,
    },
  },
  patients: [{ id: "p", recordNumber: "PT1" }],
  practitioners: [{ id: "d", isActive: true, isBookable: true, durationMinutes: 30 }],
  appointments: [visit],
} as PortalWorkspace;
const row = {
  id: visit.id,
  status: "scheduled" as const,
  start,
  version: start,
  registration: "Not submitted" as const,
  position: null,
  name: "Test",
  phone: null,
  email: null,
  token: null,
};
it("submits the reviewed visit for staff approval without self-verifying", async () => {
  const refresh = vi.fn();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(portalVisitAction).mockResolvedValue({ ok: true, rows: [row] });
  render(<VisitPanel w={w} refresh={refresh} />);
  fireEvent.click(await screen.findByText("Confirm my details"));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(portalVisitAction).toHaveBeenCalledWith({
    data: {
      organizationId: w.organization.id,
      kind: "submit",
      expectedStart: start,
      appointmentId: visit.id,
      version: start,
    },
  });
});
it("shows queue rank separately from the token", async () => {
  vi.mocked(portalVisitAction).mockResolvedValue({
    ok: true,
    rows: [{ ...row, status: "waiting", position: 3, token: "Q-012" }],
  });
  render(<VisitPanel w={w} queue refresh={vi.fn()} />);
  expect(await screen.findByText(/2 ahead/)).toHaveTextContent("Q-012");
});
it("requires consent before moving the original appointment", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
  vi.mocked(portalVisitAction).mockResolvedValue({ ok: true, rows: [] });
  const refresh = vi.fn();
  render(<MoveVisit visit={visit} w={w} refresh={refresh} />);
  fireEvent.click(screen.getByText("Reschedule"));
  fireEvent.change(screen.getByLabelText(/New date/), {
    target: { value: calendarDayPlus(clinicDate(new Date(), "Asia/Kolkata"), 3) },
  });
  const option = (await screen.findByText("09:00")) as HTMLOptionElement;
  fireEvent.change(screen.getByLabelText(/New time/), { target: { value: option.value } });
  fireEvent.click(screen.getByText("Review new time"));
  expect(confirm).toHaveBeenCalled();
  expect(portalVisitAction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review new time"));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(portalVisitAction).toHaveBeenCalledWith({
    data: {
      kind: "move",
      organizationId: w.organization.id,
      appointmentId: visit.id,
      expectedStart: start,
      startsAt: option.value,
    },
  });
});
it("saves timeout and clinic settings together", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(changePortalAdmin).mockResolvedValue({ ok: true });
  const refresh = vi.fn();
  render(<ReceptionControl w={{ ...w, role: "administrator" }} refresh={refresh} />);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "45" } });
  fireEvent.click(screen.getByText("Review and save"));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(changePortalAdmin).toHaveBeenCalledWith({
    data: expect.objectContaining({ timeout: 45, kind: "reception", version: start }),
  });
});
