import { z } from "zod";
import {
  calendarDayPlus,
  clinicDate,
  type AvailabilityRequest,
  type BookingRequest,
  type CandidateSlot,
  type MonthAvailability,
} from "./portal-appointments";
import { normalizePatientPhone, requiredPatientPhone } from "./portal-registration";
import type { ActionResult, PortalWorkspace } from "./portal-types";
import type { DemoIntent, Language } from "./receptionist";

export const bookingIdentitySchema = z
  .object({
    organizationId: z.uuid(),
    phone: requiredPatientPhone,
    birthDate: z.iso.date(),
  })
  .strict();

export type BookingIdentity = z.infer<typeof bookingIdentitySchema>;
export type BookingTurnHandler = (
  text: string,
  language: Language,
  intent?: DemoIntent,
  signal?: AbortSignal,
) => Promise<boolean>;
type Doctor = Pick<PortalWorkspace["practitioners"][number], "id" | "name">;
type State =
  | { step: "phone" }
  | { step: "birth"; phone: string }
  | { step: "doctor"; patientId: string; doctors: Doctor[]; offset: number }
  | { step: "date"; patientId: string; doctor: Doctor }
  | {
      step: "slot";
      patientId: string;
      doctor: Doctor;
      date: string;
      slots: CandidateSlot[];
      offset: number;
    }
  | { step: "confirm"; patientId: string; doctor: Doctor; date: string; slot: CandidateSlot }
  | { step: "staff" | "done" | "uncertain" };
export type BookingState = State;
type Reply = { state: State; message: string; bookedId?: string };
export type BookingServices = {
  identify: (data: BookingIdentity) => Promise<ActionResult<{ patientId: string }>>;
  availability: (data: AvailabilityRequest) => Promise<ActionResult<MonthAvailability>>;
  book: (data: BookingRequest) => Promise<ActionResult<{ appointmentId: string }>>;
};
const messages = {
  phone: [
    "Please say or type the registered phone number. For a new patient, say new patient or choose Book with staff.",
    "నమోదైన ఫోన్ నంబర్ చెప్పండి లేదా టైప్ చేయండి. కొత్త రోగి అయితే కొత్త రోగి అని చెప్పండి లేదా సిబ్బంది సహాయం ఎంచుకోండి.",
    "पंजीकृत फोन नंबर बोलें या लिखें। नए मरीज के लिए नया मरीज बोलें या स्टाफ की मदद चुनें।",
  ],
  birth: [
    "Now give the date of birth in day-month-year format, for example 12-08-2000.",
    "ఇప్పుడు పుట్టిన తేదీని రోజు-నెల-సంవత్సరం రూపంలో చెప్పండి లేదా టైప్ చేయండి. ఉదాహరణ 12-08-2000.",
    "अब जन्म की तारीख दिन-महीना-साल के रूप में बताएं या लिखें। उदाहरण 12-08-2000।",
  ],
  staff: [
    "I couldn't safely match or continue this booking. Please use Book with staff. No appointment has been confirmed.",
    "బుకింగ్‌ను సురక్షితంగా కొనసాగించలేకపోయాను. సిబ్బంది సహాయంతో బుక్ చేయండి. అపాయింట్‌మెంట్ నిర్ధారించబడలేదు.",
    "मैं सुरक्षित रूप से बुकिंग जारी नहीं रख सका। स्टाफ की मदद से बुक करें। अपॉइंटमेंट की पुष्टि नहीं हुई है।",
  ],
  doctor: [
    "Choose a doctor by number or exact name. Say more for the next options.",
    "వైద్యుడి సంఖ్య లేదా పేరు చెప్పండి. మరిన్ని ఎంపికల కోసం మరిన్ని అని చెప్పండి.",
    "डॉक्टर का नंबर या पूरा नाम बताएं। अगले विकल्पों के लिए और बोलें।",
  ],
  date: [
    "Which date? Say today, tomorrow, or enter a date as DD-MM-YYYY.",
    "ఏ తేదీ కావాలి? ఈరోజు, రేపు లేదా రోజు-నెల-సంవత్సరం చెప్పండి.",
    "किस तारीख को? आज, कल या दिन-महीना-साल बताएं।",
  ],
  unavailable: [
    "No available time was found for that date. Choose another date.",
    "ఆ తేదీన సమయం అందుబాటులో లేదు. మరో తేదీ ఎంచుకోండి.",
    "उस तारीख को समय उपलब्ध नहीं है। कोई दूसरी तारीख चुनें।",
  ],
  slot: [
    "Choose a listed time by its number or 24-hour time. Say more for additional times.",
    "సమయాన్ని సంఖ్య లేదా 24 గంటల సమయంతో ఎంచుకోండి. మరిన్ని సమయాల కోసం మరిన్ని అని చెప్పండి.",
    "समय का नंबर या 24 घंटे का समय बताएं। अन्य समय के लिए और बोलें।",
  ],
  confirm: [
    "Say confirm or yes to book; say no to choose another date. Nothing is booked yet.",
    "బుక్ చేయడానికి అవును లేదా నిర్ధారించండి అని చెప్పండి. మరో తేదీకి కాదు అని చెప్పండి. ఇంకా బుక్ కాలేదు.",
    "बुक करने के लिए हाँ या पुष्टि करें बोलें। दूसरी तारीख के लिए नहीं बोलें। अभी बुक नहीं हुआ है।",
  ],
  booked: [
    "Your appointment has been booked successfully.",
    "మీ అపాయింట్‌మెంట్ విజయవంతంగా బుక్ అయింది.",
    "आपका अपॉइंटमेंट सफलतापूर्वक बुक हो गया है।",
  ],
  uncertain: [
    "Booking could not be confirmed. Ask staff to check the appointments list before attempting another booking.",
    "బుకింగ్ నిర్ధారణ కాలేదు. మళ్లీ బుక్ చేయడానికి ముందు సిబ్బందిని అపాయింట్‌మెంట్ల జాబితా తనిఖీ చేయమని అడగండి.",
    "बुकिंग की पुष्टि नहीं हो सकी। दोबारा बुक करने से पहले स्टाफ से अपॉइंटमेंट सूची जांचने को कहें।",
  ],
  retry: [
    "That time could not be booked. Choose another date or ask staff.",
    "ఆ సమయం బుక్ కాలేదు. మరో తేదీ ఎంచుకోండి లేదా సిబ్బంది సహాయం పొందండి.",
    "वह समय बुक नहीं हो सका। दूसरी तारीख चुनें या स्टाफ से मदद लें।",
  ],
} as const;
function msg(key: keyof typeof messages, lang: Language) {
  return messages[key][["English", "Telugu", "Hindi"].indexOf(lang)] ?? messages[key][0];
}
export function bookingPrompt(lang: Language) {
  return msg("phone", lang);
}
export function digits(text: string) {
  return text.replace(/[०-९౦-౯]/gu, (c) =>
    String(c.charCodeAt(0) - (c >= "౦" && c <= "౯" ? 0x0c66 : 0x0966)),
  );
}
function normalized(text: string) {
  return digits(text)
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/u, "")
    .trim();
}
export function parseBookingDate(text: string) {
  const value = normalized(text).replace(/\s*[-/]\s*|\s+/g, "-");
  const parts = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(value);
  const iso = parts
    ? parts[3] + "-" + parts[2]!.padStart(2, "0") + "-" + parts[1]!.padStart(2, "0")
    : value;
  return z.iso.date().safeParse(iso).success ? iso : "";
}
const choices = [
  ["one", "first", "ఒకటి", "మొదటి", "एक", "पहला"],
  ["two", "second", "రెండు", "दूसरा", "दो"],
  ["three", "third", "మూడు", "तीन", "तीसरा"],
  ["four", "fourth", "నాలుగు", "चार", "चौथा"],
  ["five", "fifth", "ఐదు", "पाँच", "पांच"],
  ["six", "sixth", "ఆరు", "छह"],
];
function choice(text: string) {
  const v = normalized(text).replace(/^(option|number)\s+/u, "");
  return /^\d{1,2}$/.test(v) ? Number(v) - 1 : choices.findIndex((c) => c.includes(v));
}
const yes = [
  "yes",
  "confirm",
  "yes confirm",
  "yes please",
  "అవును",
  "నిర్ధారించండి",
  "हाँ",
  "हां",
  "पुष्टि करें",
];
const no = ["no", "no thanks", "కాదు", "లేదు", "नहीं", "नही"];
const more = ["more", "next", "మరిన్ని", "और", "अगला"];
const newPatient = ["new patient", "కొత్త రోగి", "नया मरीज", "नया मरीज़"];
const pageSize = 4;
function doctorPrompt(state: Extract<State, { step: "doctor" }>, lang: Language) {
  return (
    msg("doctor", lang) +
    " " +
    state.doctors
      .slice(state.offset, state.offset + pageSize)
      .map((d, i) => i + 1 + ". " + d.name)
      .join("; ")
  );
}
function slotPrompt(state: Extract<State, { step: "slot" }>, lang: Language) {
  return (
    msg("slot", lang) +
    " " +
    state.slots
      .slice(state.offset, state.offset + pageSize)
      .map((s, i) => i + 1 + ". " + s.label)
      .join("; ")
  );
}
export async function advanceBooking(
  state: State,
  text: string,
  lang: Language,
  w: PortalWorkspace,
  services: BookingServices,
  now = new Date(),
): Promise<Reply> {
  const value = normalized(text);
  const reply = (state: State, message: string): Reply => ({ state, message });
  const staff = () => reply({ step: "staff" }, msg("staff", lang));
  if (state.step === "done") return reply(state, msg("booked", lang));
  if (state.step === "uncertain") return reply(state, msg("uncertain", lang));
  if (state.step === "staff" || newPatient.includes(value) || !w.clinic) return staff();
  const today = clinicDate(now, w.clinic.timezone);
  if (!today) return staff();
  switch (state.step) {
    case "phone": {
      const phone = normalizePatientPhone(
        digits(text)
          .replace(/(?:[.!?।])$/u, "")
          .trim(),
      );
      return phone
        ? reply({ step: "birth", phone }, msg("birth", lang))
        : reply(state, msg("phone", lang));
    }
    case "birth": {
      const birthDate = parseBookingDate(text);
      if (!birthDate || birthDate > today || birthDate < "1900-01-01")
        return reply(state, msg("birth", lang));
      try {
        const result = await services.identify({
          organizationId: w.organization.id,
          phone: state.phone,
          birthDate,
        });
        const doctors = w.practitioners
          .filter((d) => d.isActive && d.isBookable)
          .map(({ id, name }) => ({ id, name }));
        if (!result.ok || !doctors.length) return staff();
        const next = { step: "doctor", patientId: result.patientId, doctors, offset: 0 } as const;
        return reply(next, doctorPrompt(next, lang));
      } catch {
        return staff();
      }
    }
    case "doctor": {
      if (more.includes(value)) {
        const next = {
          ...state,
          offset: state.offset + pageSize < state.doctors.length ? state.offset + pageSize : 0,
        };
        return reply(next, doctorPrompt(next, lang));
      }
      const index = choice(text);
      const named = state.doctors.filter((d) => normalized(d.name) === value);
      const doctor =
        index >= 0 && index < pageSize
          ? state.doctors[state.offset + index]
          : named.length === 1
            ? named[0]
            : undefined;
      return doctor
        ? reply({ step: "date", patientId: state.patientId, doctor }, msg("date", lang))
        : reply(state, doctorPrompt(state, lang));
    }
    case "date": {
      const date = ["today", "ఈరోజు", "ఈ రోజు", "आज"].includes(value)
        ? today
        : ["tomorrow", "రేపు", "कल"].includes(value)
          ? calendarDayPlus(today, 1)
          : parseBookingDate(text);
      if (!date || date < today || date > calendarDayPlus(today, 365))
        return reply(state, msg("date", lang));
      try {
        const result = await services.availability({
          organizationId: w.organization.id,
          patientId: state.patientId,
          practitionerId: state.doctor.id,
          month: date.slice(0, 7),
        });
        if (!result.ok) return reply(state, msg("retry", lang));
        const slots =
          result.days
            .find((d) => d.date === date)
            ?.slots.filter((s) => s.available && Date.parse(s.startsAt) > now.getTime()) ?? [];
        if (!slots.length) return reply(state, msg("unavailable", lang));
        const next = {
          step: "slot",
          patientId: state.patientId,
          doctor: state.doctor,
          date,
          slots,
          offset: 0,
        } as const;
        return reply(next, slotPrompt(next, lang));
      } catch {
        return reply(state, msg("retry", lang));
      }
    }
    case "slot": {
      if (more.includes(value)) {
        const next = {
          ...state,
          offset: state.offset + pageSize < state.slots.length ? state.offset + pageSize : 0,
        };
        return reply(next, slotPrompt(next, lang));
      }
      const index = choice(text);
      const slot =
        index >= 0 && index < pageSize
          ? state.slots[state.offset + index]
          : state.slots.find((s) => s.label === value);
      if (!slot) return reply(state, slotPrompt(state, lang));
      const next = {
        step: "confirm",
        patientId: state.patientId,
        doctor: state.doctor,
        date: state.date,
        slot,
      } as const;
      return reply(
        next,
        state.doctor.name + " · " + state.date + " · " + slot.label + ". " + msg("confirm", lang),
      );
    }
    case "confirm": {
      const back = { step: "date", patientId: state.patientId, doctor: state.doctor } as const;
      if (no.includes(value)) return reply(back, msg("date", lang));
      if (!yes.includes(value))
        return reply(
          state,
          state.doctor.name +
            " · " +
            state.date +
            " · " +
            state.slot.label +
            ". " +
            msg("confirm", lang),
        );
      // A selected slot may have been taken; the existing server transaction rechecks availability.
      if (Date.parse(state.slot.startsAt) <= now.getTime()) return reply(back, msg("retry", lang));
      try {
        const saved = await services.book({
          organizationId: w.organization.id,
          patientId: state.patientId,
          practitionerId: state.doctor.id,
          startsAt: state.slot.startsAt,
          type: "Consultation",
        });
        if (!saved.ok) return reply({ step: "uncertain" }, msg("uncertain", lang));
        return {
          ...reply(
            { step: "done" },
            msg("booked", lang) +
              " " +
              state.doctor.name +
              " · " +
              state.date +
              " · " +
              state.slot.label,
          ),
          bookedId: saved.appointmentId,
        };
      } catch {
        return reply({ step: "uncertain" }, msg("uncertain", lang));
      }
    }
  }
}
