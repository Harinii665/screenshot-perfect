import { describe, expect, it, vi } from "vitest";
import {
  advanceBooking,
  parseBookingDate,
  type BookingServices,
  type BookingState,
} from "@/lib/portal-conversation";
import type { PortalWorkspace } from "@/lib/portal-types";

const doctor = {
  id: "doctor1",
  name: "Dr. Elena Marsh",
  specialty: "General Medicine",
  hasAccount: true,
  isActive: true,
  isBookable: true,
  durationMinutes: 30,
};
const w = {
  organization: { id: "org", name: "Test", isFictional: true },
  role: "operations_staff",
  clinic: { timezone: "Asia/Kolkata" },
  practitioners: [doctor],
} as PortalWorkspace;
const now = new Date("2026-12-21T01:00:00Z");
const slot = { label: "10:00", startsAt: "2026-12-22T04:30:00.000Z" };
const confirmation: BookingState = {
  step: "confirm",
  patientId: "patient1",
  doctor: { id: doctor.id, name: doctor.name },
  date: "2026-12-22",
  slot,
};
function services(): BookingServices {
  return {
    identify: vi.fn(async () => ({ ok: true as const, patientId: "patient1" })),
    availability: vi.fn(async () => ({
      ok: true as const,
      month: "2026-12",
      durationMinutes: 30,
      days: [
        {
          date: "2026-12-22",
          state: "available" as const,
          slots: [
            { ...slot, available: true },
            { label: "11:00", startsAt: "2026-12-22T05:30:00.000Z", available: false },
          ],
        },
      ],
    })),
    book: vi.fn(async () => ({ ok: true as const, appointmentId: "appt1" })),
  };
}
describe("guided booking", () => {
  it("validates dates and non-Latin digits", () => {
    expect(parseBookingDate("१२-०८-२०००")).toBe("2000-08-12");
    expect(parseBookingDate("౧౨-౦౮-౨౦౦౦")).toBe("2000-08-12");
    expect(parseBookingDate("31-02-2026")).toBe("");
  });
  it("uses only available slots and requires an explicit multilingual confirmation", async () => {
    const api = services();
    let state: BookingState = { step: "phone" };
    for (const input of ["+12025550101", "12-08-2000", "ఒకటి", "రేపు", "౧"]) {
      state = (await advanceBooking(state, input, "Telugu", w, api, now)).state;
    }
    expect(state).toMatchObject(confirmation);
    expect(api.book).not.toHaveBeenCalled();
    expect((await advanceBooking(state, "maybe", "English", w, api, now)).state).toEqual(state);
    expect(api.book).not.toHaveBeenCalled();
    const result = await advanceBooking(state, "అవును", "Telugu", w, api, now);
    expect(result.bookedId).toBe("appt1");
    expect(api.book).toHaveBeenCalledTimes(1);
    await advanceBooking(result.state, "yes", "English", w, api, now);
    expect(api.book).toHaveBeenCalledTimes(1);
  });
  it("refuses a wrong identity and offers staff", async () => {
    const api = services();
    vi.mocked(api.identify).mockResolvedValue({ ok: false, error: "No unique patient match" });
    const result = await advanceBooking(
      { step: "birth", phone: "+12025550101" },
      "12-08-2000",
      "English",
      w,
      api,
      now,
    );
    expect(result.state.step).toBe("staff");
    expect(api.book).not.toHaveBeenCalled();
  });
  it("declining confirmation does not book", async () => {
    const api = services();
    expect((await advanceBooking(confirmation, "नहीं", "Hindi", w, api, now)).state.step).toBe(
      "date",
    );
    expect(api.book).not.toHaveBeenCalled();
  });
  it("blocks a second write after an unconfirmed booking", async () => {
    const api = services();
    vi.mocked(api.book).mockRejectedValue(new Error("connection dropped"));
    const result = await advanceBooking(confirmation, "yes", "English", w, api, now);
    expect(result.state.step).toBe("uncertain");
    await advanceBooking(result.state, "yes", "English", w, api, now);
    expect(api.book).toHaveBeenCalledTimes(1);
  });
  it("rejects a stale slot even on confirmation", async () => {
    const api = services();
    expect(
      (await advanceBooking(confirmation, "yes", "English", w, api, new Date("2026-12-23"))).state
        .step,
    ).toBe("date");
    expect(api.book).not.toHaveBeenCalled();
  });
});
