import { classifyReceptionInput } from "@/lib/receptionist";
import { parseSpokenPhone } from "@/lib/portal-spoken-input";
import { describe, expect, it, vi } from "vitest";
import {
  advanceBooking,
  startBooking,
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
  organization: { id: "10000000-0000-4000-8000-000000000001", name: "Test", isFictional: true },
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
    register: vi.fn(async () => ({
      ok: true as const,
      patientId: "patient2",
      recordNumber: "PT-TEST",
    })),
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
    let state: BookingState = { step: "name" };
    for (const input of ["Arjun Test", "+12025550101", "12-08-2000", "ఒకటి", "రేపు", "౧"]) {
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
      { step: "birth", name: "Arjun Test", phone: "+12025550101" },
      "12-08-2000",
      "English",
      w,
      api,
      now,
    );
    expect(result.state).toEqual({ step: "name", attempts: 1 });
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

it("accepts spoken digit words and only known numeric phone formats", () => {
  expect(parseSpokenPhone("plus one two zero two five five five zero one zero one")).toBe(
    "+12025550101",
  );
  expect(parseSpokenPhone("12025550101")).toBe("+12025550101");
  expect(parseSpokenPhone("प्लस एक दो शून्य दो पांच पांच पांच शून्य एक शून्य एक")).toBe(
    "+12025550101",
  );
  expect(
    parseSpokenPhone("ప్లస్ ఒకటి రెండు సున్నా రెండు ఐదు ఐదు ఐదు సున్నా ఒకటి సున్నా ఒకటి"),
  ).toBe("+12025550101");
  expect(
    parseSpokenPhone("my phone number is plus one two zero two triple five zero one zero one"),
  ).toBe("+12025550101");
  expect(parseSpokenPhone("five or six random digits")).toBe("");
  expect(parseSpokenPhone("1234567890123")).toBe("");
});
it("accepts common spoken calendar dates without guessing ambiguous formats", () => {
  expect(parseBookingDate("12 August 2000")).toBe("2000-08-12");
  expect(parseBookingDate("twelfth of august two thousand")).toBe("2000-08-12");
  expect(parseBookingDate("12 अगस्त 2000")).toBe("2000-08-12");
  expect(parseBookingDate("12 ఆగస్టు 2000")).toBe("2000-08-12");
  expect(parseBookingDate("बारह अगस्त दो हजार")).toBe("2000-08-12");
  expect(parseBookingDate("పన్నెండు ఆగస్టు రెండు వేల")).toBe("2000-08-12");
  expect(parseBookingDate("February 31 2000")).toBe("");
});
it("accepts repeated affirmative words but not contradictory confirmation", async () => {
  const api = services();
  expect((await advanceBooking(confirmation, "yes no", "English", w, api, now)).state).toEqual(
    confirmation,
  );
  expect(api.book).not.toHaveBeenCalled();
  expect((await advanceBooking(confirmation, "Yes. Yes.", "English", w, api, now)).bookedId).toBe(
    "appt1",
  );
  expect(api.book).toHaveBeenCalledTimes(1);
});
it("allows an identity retry, then hands off after three failed matches", async () => {
  const api = services();
  vi.mocked(api.identify).mockResolvedValue({ ok: false, error: "No unique patient match" });
  let state: BookingState = { step: "name" };
  for (let i = 1; i <= 3; i++) {
    state = (await advanceBooking(state, "Arjun Test", "English", w, api, now)).state;
    state = (await advanceBooking(state, "12025550101", "English", w, api, now)).state;
    state = (await advanceBooking(state, "12-09-2000", "English", w, api, now)).state;
    expect(state.step).toBe(i === 3 ? "staff" : "name");
  }
  expect(api.book).not.toHaveBeenCalled();
});
it("registers a fictional new patient only after review and continues to doctor selection", async () => {
  const api = services();
  let state: BookingState = { step: "name" };
  for (const input of ["I am a new patient", "Priya Test", "+12025550101", "12 August 2000"]) {
    state = (await advanceBooking(state, input, "English", w, api, now)).state;
  }
  expect(state.step).toBe("newConfirm");
  expect(api.register).not.toHaveBeenCalled();
  expect(api.book).not.toHaveBeenCalled();
  expect((await advanceBooking(state, "no", "English", w, api, now)).state.step).toBe("newName");
  const result = await advanceBooking(state, "confirm", "English", w, api, now);
  expect(result.state).toMatchObject({ step: "doctor", patientId: "patient2" });
  expect(result.registeredPatient).toMatchObject({
    id: "patient2",
    name: "Priya Test",
    recordNumber: "PT-TEST",
  });
  expect(api.register).toHaveBeenCalledTimes(1);
  expect(api.book).not.toHaveBeenCalled();
});
it("does not repeat an unconfirmed registration write", async () => {
  const api = services();
  vi.mocked(api.register).mockRejectedValue(new Error("lost response"));
  const state: BookingState = {
    step: "newConfirm",
    name: "Priya Test",
    phone: "+12025550101",
    birthDate: "2000-08-12",
  };
  const result = await advanceBooking(state, "yes", "English", w, api, now);
  expect(result.state.step).toBe("registrationUncertain");
  await advanceBooking(result.state, "yes", "English", w, api, now);
  expect(api.register).toHaveBeenCalledTimes(1);
});

it("accepts speech transcription variants of a DOB without guessing incomplete dates", () => {
  for (const text of [
    "Twelve zero eight two thousand",
    "12 08 two thousand",
    "My date of birth is 12th August 2000.",
    "August twelfth, two thousand",
    "12 08 2 0 0 0",
    "12082000",
    "12, 08, 2000",
    "one two zero eight two zero zero zero",
    "12 August twenty hundred",
  ])
    expect(parseBookingDate(text), text).toBe("2000-08-12");
  expect(parseBookingDate("12 August nineteen ninety nine")).toBe("1999-08-12");
  expect(parseBookingDate("12 08")).toBe("");
  expect(parseBookingDate("12 August")).toBe("");
  expect(parseBookingDate("31 February 2000")).toBe("");
  expect(parseBookingDate("12 August 2000 or 2001")).toBe("");
});

it("retries incomplete spoken DOB and identifies only on a valid parsed date", async () => {
  const api = services();
  const state: BookingState = { step: "birth", name: "Arjun Test", phone: "+12025550101" };
  const incomplete = await advanceBooking(state, "twelve August", "English", w, api, now);
  expect(incomplete.state).toEqual(state);
  expect(incomplete.message).toContain("didn't recognise a complete date");
  expect(api.identify).not.toHaveBeenCalled();
  const valid = await advanceBooking(
    state,
    "twelve zero eight two thousand",
    "English",
    w,
    api,
    now,
  );
  expect(valid.state.step).toBe("doctor");
  expect(api.identify).toHaveBeenCalledWith(expect.objectContaining({ birthDate: "2000-08-12" }));
});

it("collects a registered name before phone and DOB and sends all three together", async () => {
  const api = services();
  let state: BookingState = { step: "name" };
  state = (await advanceBooking(state, "12345", "English", w, api, now)).state;
  expect(state.step).toBe("name");
  state = (await advanceBooking(state, "My name is Arjun Test.", "English", w, api, now)).state;
  expect(state).toMatchObject({ step: "phone", name: "Arjun Test" });
  state = (await advanceBooking(state, "+12025550101", "English", w, api, now)).state;
  expect(api.identify).not.toHaveBeenCalled();
  await advanceBooking(state, "12 August 2000", "English", w, api, now);
  expect(api.identify).toHaveBeenCalledWith({
    organizationId: w.organization.id,
    name: "Arjun Test",
    phone: "+12025550101",
    birthDate: "2000-08-12",
  });
});

it.each([
  "New patient, please!",
  "Okay, new patient.",
  "New patient. New patient.",
  "I’m a new patient.",
  "I haven't registered before",
  "नई मरीज",
  "नया पेशेंट",
  "కొత్త పేషెంట్",
  "kotha rogi",
])("recognises spoken new-patient variants at every existing-identity step: %s", async (text) => {
  const api = services();
  const states: BookingState[] = [
    { step: "name" },
    { step: "phone", name: "Arjun Test" },
    { step: "birth", name: "Arjun Test", phone: "+12025550101" },
  ];
  for (const state of states)
    expect((await advanceBooking(state, text, "English", w, api, now)).state.step).toBe("newName");
  expect(api.register).not.toHaveBeenCalled();
  expect(api.identify).not.toHaveBeenCalled();
});

it("does not treat negated or ambiguous phrases as new registration", async () => {
  const api = services();
  const state: BookingState = { step: "phone", name: "Arjun Test" };
  for (const text of ["not a new patient", "new patient or existing patient", "no, new patient"]) {
    const retry = await advanceBooking(state, text, "English", w, api, now);
    expect(retry.state).toEqual(state);
    expect(retry.message).toContain("couldn't recognise a complete phone number");
  }
  expect(api.register).not.toHaveBeenCalled();
});

it("accepts a labelled spoken number with typographic pauses, but keeps validation strict", () => {
  expect(
    parseSpokenPhone("My contact number: plus one two zero two — triple five zero one zero one."),
  ).toBe("+12025550101");
  expect(parseSpokenPhone("Phone number: 12025550101")).toBe("+12025550101");
  expect(parseSpokenPhone("0005550128")).toBe("");
  expect(parseSpokenPhone("one two three")).toBe("");
  expect(parseSpokenPhone("phone number: one two three or four five six")).toBe("");
});

it("remembers tomorrow morning through new registration and requires booking confirmation", async () => {
  const api = services();
  let state = startBooking("Could you arrange an appointment for me tomorrow morning?", w, now);
  expect(state.preference).toEqual({ date: "2026-12-22", period: "morning" });
  for (const text of [
    "New patient, please",
    "Priya Test",
    "+12025550101",
    "12 August 2000",
    "confirm",
    "1",
  ])
    state = (await advanceBooking(state, text, "English", w, api, now)).state;
  expect(state).toMatchObject({
    step: "date",
    preference: { date: "2026-12-22", period: "morning" },
  });
  const next = await advanceBooking(state, "yes", "English", w, api, now);
  expect(next.state).toMatchObject({ step: "slot", date: "2026-12-22", slots: [slot] });
  expect(next.message).toContain("2026-12-22");
  expect(next.message).toContain("morning");
  expect(api.book).not.toHaveBeenCalled();
  const confirm = await advanceBooking(next.state, "1", "English", w, api, now);
  expect(confirm.state.step).toBe("confirm");
  expect(api.book).not.toHaveBeenCalled();
  expect((await advanceBooking(confirm.state, "yes", "English", w, api, now)).bookedId).toBe(
    "appt1",
  );
});

it("does not silently offer afternoon when morning is requested; any time explicitly removes the preference", async () => {
  const api = services();
  vi.mocked(api.availability).mockResolvedValue({
    ok: true,
    month: "2026-12",
    durationMinutes: 30,
    days: [
      {
        date: "2026-12-22",
        state: "available",
        slots: [{ label: "14:00", startsAt: "2026-12-22T08:30:00.000Z", available: true }],
      },
    ],
  });
  const state: BookingState = {
    step: "date",
    patientId: "patient1",
    doctor,
    preference: { date: "2026-12-22", period: "morning" },
  };
  const noMorning = await advanceBooking(state, "yes", "English", w, api, now);
  expect(noMorning.state.step).toBe("date");
  expect(noMorning.message).toContain("No available times match");
  const alternative = await advanceBooking(noMorning.state, "any time", "English", w, api, now);
  expect(alternative.state).toMatchObject({
    step: "slot",
    date: "2026-12-22",
    slots: [{ label: "14:00" }],
  });
  expect(alternative.state.preference?.period).toBeUndefined();
  expect(api.book).not.toHaveBeenCalled();
});

it("can change the date at slot selection without confirming or writing", async () => {
  const api = services();
  const current: BookingState = {
    step: "slot",
    patientId: "patient1",
    doctor,
    date: "2026-12-22",
    slots: [slot],
    offset: 0,
    preference: { date: "2026-12-22", period: "morning" },
  };
  const changed = await advanceBooking(current, "today", "English", w, api, now);
  expect(changed.state).toMatchObject({
    step: "date",
    preference: { date: "2026-12-21", period: "morning" },
  });
  expect(api.book).not.toHaveBeenCalled();
});
it.each([
  ["कल सुबह अपॉइंटमेंट चाहिए", "morning"],
  ["రేపు మధ్యాహ్నం అపాయింట్‌మెంట్ కావాలి", "afternoon"],
])("detects explicit multilingual date preferences: %s", (text, period) => {
  expect(startBooking(text, w, now).preference).toEqual({ date: "2026-12-22", period });
});
it("does not guess a date or time from alternatives or negated requests", () => {
  for (const text of [
    "tomorrow or today",
    "not tomorrow morning",
    "the day after tomorrow",
    "morning or afternoon",
  ])
    expect(startBooking(text, w, now).preference).toBeUndefined();
});

it("does not treat a repeated new patient command as a patient's name", async () => {
  const api = services();
  const state: BookingState = { step: "newName" };
  expect((await advanceBooking(state, "new patient", "English", w, api, now)).state).toEqual(state);
  expect(api.register).not.toHaveBeenCalled();
});

it("can clear a morning preference before any date has been selected", async () => {
  const api = services();
  const state: BookingState = {
    step: "date",
    patientId: "patient1",
    doctor,
    preference: { period: "morning" },
  };
  const next = await advanceBooking(state, "any time", "English", w, api, now);
  expect(next.state.preference?.period).toBeUndefined();
  expect(api.availability).not.toHaveBeenCalled();
});

it("warns about a same-doctor same-day appointment before booking, without blocking a separate slot", async () => {
  const api = services();
  const withVisits = {
    ...w,
    appointments: [
      {
        id: "old",
        patientId: "patient1",
        practitionerId: doctor.id,
        startsAt: "2026-12-22T03:30:00Z",
        status: "confirmed",
        type: "Consultation",
        patientName: "Fictional Patient",
        practitionerName: doctor.name,
        location: "Room 1",
      },
    ],
  };
  const state: BookingState = {
    step: "slot",
    patientId: "patient1",
    doctor,
    date: "2026-12-22",
    slots: [slot],
    offset: 0,
  };
  const review = await advanceBooking(state, "1", "English", withVisits, api, now);
  expect(review.message).toContain("already show an appointment");
  expect(api.book).not.toHaveBeenCalled();
  const booked = await advanceBooking(review.state, "yes", "English", withVisits, api, now);
  expect(booked.bookedId).toBe("appt1");
  expect(api.book).toHaveBeenCalledTimes(1);
  const other = await advanceBooking(
    { ...state, patientId: "different-patient" },
    "1",
    "English",
    withVisits,
    services(),
    now,
  );
  expect(other.message).not.toContain("already show an appointment");
});

it.each([
  "Kal doctor ka appointment milega?",
  "Repu doctor appointment unda?",
  "Can I see a doctor tomorrow morning?",
  "मुझे कल सुबह appointment चाहिए",
  "నాకు రేపు ఉదయం appointment కావాలి",
])("keeps the clinic-local requested day for %s", (text) => {
  expect(startBooking(text, w, now).preference?.date).toBe("2026-12-22");
});
it("answers an hours interruption and repeats the current identity question privately", async () => {
  const api = services();
  const clinic = {
    ...w.clinic!,
    name: "Demo",
    opensAt: "09:00",
    closesAt: "17:00",
    workingDays: [1, 2, 3],
  };
  const state: BookingState = {
    step: "phone",
    name: "Fictional Person",
    preference: { date: "2026-12-22" },
  };
  const result = await advanceBooking(
    state,
    "What time do you close?",
    "English",
    { ...w, clinic },
    api,
    now,
  );
  expect(result.state).toEqual(state);
  expect(result.message).toContain("Demo demo reception is open");
  expect(result.message).toContain("registered phone number");
  expect(result.message).not.toContain("Fictional Person");
  expect(api.identify).not.toHaveBeenCalled();
});
it("can correct a phone before registration without writing or repeating private data", async () => {
  const api = services();
  const result = await advanceBooking(
    {
      step: "newConfirm",
      name: "Fictional Person",
      phone: "+12025550101",
      birthDate: "2000-01-01",
    },
    "wrong number",
    "English",
    w,
    api,
    now,
  );
  expect(result.state).toEqual({ step: "newPhone", name: "Fictional Person" });
  expect(result.message).not.toContain("12025550101");
  expect(api.register).not.toHaveBeenCalled();
});
it.each(["change doctor", "डॉक्टर बदलें", "వేరే డాక్టర్"])(
  "discards a selected slot on %s",
  async (text) => {
    const api = services();
    const result = await advanceBooking(confirmation, text, "English", w, api, now);
    expect(result.state.step).toBe("doctor");
    expect(result.state).not.toHaveProperty("slot");
    expect(api.book).not.toHaveBeenCalled();
  },
);
it.each(["tomorrow morning instead", "kal subah", "రేపు ఉదయం", "change time"])(
  "rechecks availability before a new selection for %s",
  async (text) => {
    const api = services();
    const result = await advanceBooking(confirmation, text, "English", w, api, now);
    expect(result.state.step).toBe("slot");
    expect(api.availability).toHaveBeenCalledOnce();
    const next = await advanceBooking(result.state, "yes", "English", w, api, now);
    expect(next.state.step).toBe("slot");
    expect(api.book).not.toHaveBeenCalled();
  },
);
it("repeats confirmation in Telugu without submitting anything", async () => {
  const api = services();
  const reply = await advanceBooking(confirmation, "మళ్లీ చెప్పండి", "Telugu", w, api, now);
  expect(reply.message).toContain("10:00");
  expect(reply.message).toContain("అవును");
  expect(api.book).not.toHaveBeenCalled();
});
it("does not carry a declined slot through a later yes", async () => {
  const api = services();
  const result = await advanceBooking(
    { ...confirmation, preference: { date: "2026-12-22" } },
    "no",
    "English",
    w,
    api,
    now,
  );
  const next = await advanceBooking(result.state, "yes", "English", w, api, now);
  expect(next.state.step).toBe("date");
  expect(api.availability).not.toHaveBeenCalled();
  expect(api.book).not.toHaveBeenCalled();
});

it("rejects a negative Hindi registration confirmation", async () => {
  const api = services();
  const state: BookingState = {
    step: "newConfirm",
    name: "Test Person",
    phone: "+12025550101",
    birthDate: "2000-08-12",
  };
  await advanceBooking(state, "नहीं, कन्फर्म मत करें", "Hindi", w, api, now);
  expect(api.register).not.toHaveBeenCalled();
});
it.each(["कन्फर्म", "जी हाँ", "కన్ఫర్మ్", "కన్ఫామ్"])(
  "registers only after explicit review %s",
  async (text) => {
    const api = services();
    const state: BookingState = {
      step: "newConfirm",
      name: "Test Person",
      phone: "+12025550101",
      birthDate: "2000-08-12",
    };
    expect((await advanceBooking(state, text, "Hindi", w, api, now)).state.step).toBe("doctor");
    expect(api.register).toHaveBeenCalledTimes(1);
    expect(api.book).not.toHaveBeenCalled();
  },
);
it.each(["1, Doctor Elena Marsh.", "डॉक्टर एलिना मार्श।", "मुझे डॉक्टर एलिना मार्श से मिलना है।"])(
  "matches a unique listed doctor %s",
  async (text) => {
    const api = services();
    const state: BookingState = {
      step: "doctor",
      patientId: "patient1",
      doctors: [doctor],
      offset: 0,
    };
    expect((await advanceBooking(state, text, "Hindi", w, api, now)).state.step).toBe("date");
    expect(
      (await advanceBooking(state, "2, Doctor Elena Marsh", "English", w, api, now)).state.step,
    ).toBe("doctor");
  },
);
it.each(["నాకు 25-12-2026 కావాలి.", "25 కావాలి.", "25 दिसंबर।", "25th December", "25."])(
  "checks a changed date %s",
  async (text) => {
    const api = services();
    const state: BookingState = {
      step: "date",
      patientId: "patient1",
      doctor,
      preference: { date: "2026-12-22" },
    };
    expect((await advanceBooking(state, text, "Hindi", w, api, now)).state.preference?.date).toBe(
      "2026-12-25",
    );
    expect(api.book).not.toHaveBeenCalled();
  },
);
it.each([
  ["9।", "09:00"],
  ["3 గంటలకు.", "15:00"],
  ["दोपहर 3 बजे", "15:00"],
  ["12.", "12:00"],
])("uses an available time %s", async (text, label) => {
  const api = services();
  const state: BookingState = {
    step: "slot",
    patientId: "patient1",
    doctor,
    date: "2026-12-22",
    slots: [{ ...slot, label }],
    offset: 0,
  };
  expect((await advanceBooking(state, text, "Hindi", w, api, now)).state.step).toBe("confirm");
  expect(api.book).not.toHaveBeenCalled();
});
it.each(["నైన్ ఎయిట్ 7654 3210", "नाइन एट 7654 3210"])(
  "parses local English digit words %s",
  (text) => expect(parseSpokenPhone(text)).toBe("+919876543210"),
);
it.each([
  "నేను న్యూ పేషెంట్ ని",
  "nenu new patient ni",
  "मैं न्यू पेशेंट हूं",
  "main new patient hoon",
])("switches to registration %s", async (text) => {
  const r = await advanceBooking(
    { step: "phone", name: "Test Person" },
    text,
    "Telugu",
    w,
    services(),
    now,
  );
  expect(r.state.step).toBe("newName");
  expect(r.message).toContain("పేషెంట్");
});

it.each([
  "मुझे रशिम से बात करना है",
  "मुझे रिसेप्शन से बात करना है",
  "Can you connect me with someone",
  "నాకు రిసెప్షన్ తో మాట్లాడాలి",
  "mujhe madad chahiye",
  "naaku help kavali",
])("does not treat %s as a name", async (text) => {
  const api = services();
  for (const step of ["name", "newName"] as const) {
    const result = await advanceBooking({ step }, text, "Hindi", w, api, now);
    expect(result.state.step).toBe(step);
  }
  expect(api.register).not.toHaveBeenCalled();
});
it("rejects dialogue already in a pending registration", async () => {
  const api = services();
  const result = await advanceBooking(
    {
      step: "newConfirm",
      name: "मुझे रशिम से बात करना है",
      phone: "9876543210",
      birthDate: "2000-08-12",
    },
    "yes",
    "English",
    w,
    api,
    now,
  );
  expect(result.state.step).toBe("newName");
  expect(api.register).not.toHaveBeenCalled();
});
it.each(["रवि कुमार", "రవి కుమార్", "Mary Jane Thomas"])(
  "retains a valid name %s",
  async (name) => {
    const r = await advanceBooking({ step: "newName" }, name, "English", w, services(), now);
    expect(r.state).toMatchObject({ step: "newPhone", name });
  },
);
it("routes a Hindi reception request with karna to staff", () => {
  expect(classifyReceptionInput("मुझे रिसेप्शन से बात करना है।", "Hindi")).toBe("staff");
});
