import { describe, expect, it } from "vitest";
import { initialAppointments, PERSONA_PATIENT_ID } from "../data/mock";
import { availableBookingSlots, availableRescheduleSlots, bookingDates, createDemoBooking, canRescheduleAppointment, rescheduleDemoBooking } from "../lib/appointment-booking";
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


describe("Demo appointment rescheduling", () => {
  const p = defaultClinicProfile;
  const id = "APT-30120";
  const current = initialAppointments.find(a => a.id === id)!;
  it("keeps the same identity, patient, practitioner and visit type and resets registration", () => {
    const existing = { ...current, status: "Confirmed" as const, preRegistration: "Reviewed" as const };
    const snapshot = initialAppointments.map(a => a.id === id ? existing : a);
    const result = rescheduleDemoBooking(snapshot, id, { date: "2026-12-22", time: "13:30" }, p);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.appointment).toMatchObject({ id, patientId: current.patientId, practitionerId: current.practitionerId, type: current.type, status: "Scheduled", date: "2026-12-22", time: "13:30" });
    expect(result.appointment.preRegistration).toBeUndefined();
    expect(existing.time).toBe("14:00");
    expect(existing.preRegistration).toBe("Reviewed");
  });
  it("excludes the unchanged slot but allows a valid new slot", () => {
    const slots = availableRescheduleSlots(initialAppointments, p, id, "2026-12-22");
    expect(slots).toContain("13:30");
    expect(slots).not.toContain("14:00");
    expect(rescheduleDemoBooking(initialAppointments, id, { date: current.date, time: current.time }, p).ok).toBe(false);
  });
  it("revalidates both patient and practitioner conflicts and clinic days", () => {
    const byDoctor = { ...current, id: "APT-90001", patientId: "PT-20485", time: "15:00" };
    const byPatient = { ...current, id: "APT-90002", practitionerId: "PR-1001", time: "16:00" };
    const all = [...initialAppointments, byDoctor, byPatient];
    for (const [date, time] of [["2026-12-22", "15:00"], ["2026-12-22", "16:00"], ["2026-12-19", "12:00"], ["2026-12-22", "17:00"]] as const) {
      expect(rescheduleDemoBooking(all, id, { date, time }, p).ok).toBe(false);
    }
  });
  it("prevents moving cancelled, completed, waiting, or in-progress appointments and unsupported diagnostics", () => {
    for (const status of ["Cancelled", "Completed", "Checked in", "Waiting", "In consultation", "No-show"] as const) {
      const moved = { ...current, status };
      expect(canRescheduleAppointment(moved)).toBe(false);
      expect(rescheduleDemoBooking([moved], id, { date: "2026-12-22", time: "13:30" }, p).ok).toBe(false);
    }
    expect(canRescheduleAppointment({ ...current, practitionerId: "PR-1006" })).toBe(false);
    expect(rescheduleDemoBooking(initialAppointments, "missing", { date: "2026-12-22", time: "13:30" }, p).ok).toBe(false);
  });
});
