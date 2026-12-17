import { describe, expect, it } from "vitest";
import { initialAppointments, PERSONA_PATIENT_ID } from "../data/mock";
import { availableBookingSlots, bookingDates, createDemoBooking } from "../lib/appointment-booking";
import { defaultClinicProfile, defaultReceptionSettings, recordDemoBooking, startCall, submitReceptionInput } from "../lib/receptionist";

describe("Demo appointment booking", () => {
  const p = defaultClinicProfile;
  const request = {patientId:PERSONA_PATIENT_ID, practitionerId:"PR-1002", date:"2026-12-22", time:"13:30"};
  it("offers only configured working days and hours", () => {
    expect(bookingDates(p)).toContain("2026-12-18");
    expect(bookingDates(p)).not.toContain("2026-12-19");
    const slots = availableBookingSlots([],p,request.patientId,request.practitionerId,request.date);
    expect(slots[0]).toBe("09:00");
    expect(slots.at(-1)).toBe("16:30");
  });
  it("rejects unavailable appointments and prevents practitioner and patient overlap", () => {
    const conflict = {...request,time:"14:00"};
    expect(createDemoBooking(initialAppointments,conflict,p).ok).toBe(false);
    expect(createDemoBooking(initialAppointments,{...conflict,practitionerId:"PR-1001"},p).ok).toBe(false);
    expect(createDemoBooking(initialAppointments,{...request,time:"17:00"},p).ok).toBe(false);
    expect(createDemoBooking(initialAppointments,{...request,practitionerId:"PR-1006"},p).ok).toBe(false);
  });
  it("creates a unique scheduled fictional appointment and prevents a duplicate booking", () => {
    const booked = createDemoBooking(initialAppointments,request,p);
    expect(booked.ok).toBe(true);
    if (!booked.ok) throw new Error(booked.error);
    expect(booked.appointment.status).toBe("Scheduled");
    expect(initialAppointments.some(a => a.id === booked.appointment.id)).toBe(false);
    expect(createDemoBooking([...initialAppointments,booked.appointment],request,p).ok).toBe(false);
  });
  it("initiates booking from speech text but confirms only after the form succeeds", () => {
    const call = startCall("CALL-001",defaultReceptionSettings,"busy",0);
    const requested = submitReceptionInput(call,"I want to book an appointment","English",1000);
    expect(requested.bookingRequested).toBe(true);
    expect(requested.bookingId).toBeUndefined();
    const confirmed = recordDemoBooking(requested,"APT-30122","2026-12-22","13:30");
    expect(confirmed.bookingId).toBe("APT-30122");
    expect(recordDemoBooking(confirmed,"APT-30123","2026-12-22","14:30")).toBe(confirmed);
    expect(recordDemoBooking(call,"APT-30122","2026-12-22","13:30")).toBe(call);
  });
});
