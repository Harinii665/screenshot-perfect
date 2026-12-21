import { z } from "zod";
import {
  calendarDayPlus,
  clinicDate,
  type AvailabilityRequest,
  type BookingRequest,
  type CandidateSlot,
  type MonthAvailability,
} from "./portal-appointments";
import {
  requiredPatientPhone,
  patientRegistrationSchema,
  type PatientRegistration,
} from "./portal-registration";
import { digits, parseSpokenPhone, parseBookingDate } from "./portal-spoken-input";
export { parseBookingDate } from "./portal-spoken-input";
import type { ActionResult, PortalWorkspace } from "./portal-types";
import type { DemoIntent, Language } from "./receptionist";

export const bookingIdentitySchema = z
  .object({
    organizationId: z.uuid(),
    name: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(/^[\p{L}\p{M} .’'-]+$/u)
      .refine((name) => /\p{L}/u.test(name)),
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
  | { step: "name"; attempts?: number }
  | { step: "phone"; name: string; attempts?: number }
  | { step: "birth"; name: string; phone: string; attempts?: number }
  | { step: "newName" }
  | { step: "newPhone"; name: string }
  | { step: "newBirth"; name: string; phone: string }
  | { step: "newConfirm"; name: string; phone: string; birthDate: string }
  | { step: "registrationUncertain" }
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
type Reply = {
  state: State;
  message: string;
  bookedId?: string;
  registeredPatient?: {
    id: string;
    recordNumber: string;
    name: string;
    phone: string;
    birthDate: string;
  };
};
export type BookingServices = {
  register: (
    data: PatientRegistration,
  ) => Promise<ActionResult<{ patientId: string; recordNumber: string }>>;
  identify: (data: BookingIdentity) => Promise<ActionResult<{ patientId: string }>>;
  availability: (data: AvailabilityRequest) => Promise<ActionResult<MonthAvailability>>;
  book: (data: BookingRequest) => Promise<ActionResult<{ appointmentId: string }>>;
};
const messages = {
  name: [
    "Please say or type the patient's registered full name. For a new patient, say new patient.",
    "నమోదైన రోగి పూర్తి పేరు చెప్పండి లేదా టైప్ చేయండి. కొత్త రోగి అయితే కొత్త రోగి అని చెప్పండి.",
    "मरीज का पंजीकृत पूरा नाम बोलें या लिखें। नए मरीज के लिए नया मरीज बोलें।",
  ],
  phone: [
    "Please say or type the registered phone number. For a new patient, say new patient or choose Book with staff.",
    "నమోదైన ఫోన్ నంబర్ చెప్పండి లేదా టైప్ చేయండి. కొత్త రోగి అయితే కొత్త రోగి అని చెప్పండి లేదా సిబ్బంది సహాయం ఎంచుకోండి.",
    "पंजीकृत फोन नंबर बोलें या लिखें। नए मरीज के लिए नया मरीज बोलें या स्टाफ की मदद चुनें।",
  ],
  newName: [
    "I can register a new fictional patient. Say or type the full name.",
    "కొత్త కల్పిత రోగిని నమోదు చేయవచ్చు. పూర్తి పేరు చెప్పండి లేదా టైప్ చేయండి.",
    "नए काल्पनिक मरीज का पंजीकरण कर सकते हैं। पूरा नाम बोलें या लिखें।",
  ],
  newPhone: [
    "Say or type the new patient's phone number. Include the country code for international numbers.",
    "కొత్త రోగి ఫోన్ నంబర్ చెప్పండి లేదా టైప్ చేయండి.",
    "नए मरीज का फोन नंबर बोलें या लिखें।",
  ],
  newConfirm: [
    "Review the registration details shown on screen. Say confirm to register, or no to enter them again. No record has been created yet.",
    "స్క్రీన్‌పై నమోదు వివరాలు తనిఖీ చేయండి. నమోదు చేయడానికి నిర్ధారించండి లేదా మళ్లీ వివరాలు ఇవ్వడానికి కాదు చెప్పండి.",
    "स्क्रीन पर पंजीकरण विवरण जांचें। पंजीकरण के लिए पुष्टि करें बोलें, या दोबारा भरने के लिए नहीं बोलें।",
  ],
  registered: [
    "Patient registered. Registration review is still pending. You can now select a doctor.",
    "రోగి నమోదు పూర్తయింది. ధృవీకరణ ఇంకా పెండింగ్‌లో ఉంది. వైద్యుడిని ఎంచుకోండి.",
    "मरीज पंजीकृत हो गया। समीक्षा अभी बाकी है। डॉक्टर चुनें।",
  ],
  registrationUncertain: [
    "Registration was not confirmed. Ask staff to check the patient directory before trying again.",
    "నమోదు నిర్ధారణ కాలేదు. మళ్లీ ప్రయత్నించే ముందు సిబ్బందిని రోగి జాబితా తనిఖీ చేయమని అడగండి.",
    "पंजीकरण की पुष्टि नहीं हुई। फिर प्रयास करने से पहले स्टाफ से मरीज सूची जांचने को कहें।",
  ],
  identityRetry: [
    "I couldn't match those details. Please try the registered full name, phone number and date of birth again, or choose Book with staff.",
    "వివరాలు సరిపోలలేదు. నమోదైన పూర్తి పేరు, ఫోన్ నంబర్, పుట్టిన తేదీ మళ్లీ చెప్పండి లేదా సిబ్బంది సహాయం ఎంచుకోండి.",
    "विवरण मेल नहीं खाए। पंजीकृत पूरा नाम, फोन नंबर और जन्मतिथि दोबारा बताएं या स्टाफ की मदद चुनें।",
  ],
  birth: [
    "Now give the date of birth in day-month-year format, for example 12-08-2000.",
    "ఇప్పుడు పుట్టిన తేదీని రోజు-నెల-సంవత్సరం రూపంలో చెప్పండి లేదా టైప్ చేయండి. ఉదాహరణ 12-08-2000.",
    "अब जन्म की तारीख दिन-महीना-साल के रूप में बताएं या लिखें। उदाहरण 12-08-2000।",
  ],
  birthRetry: [
    "I didn't recognise a complete date. Say the day, month name and four-digit year together, for example twelve August two thousand, or type 12-08-2000.",
    "పూర్తి తేదీ గుర్తించలేకపోయాను. రోజు, నెల పేరు, సంవత్సరాన్ని ఒకేసారి చెప్పండి లేదా DD-MM-YYYY రూపంలో టైప్ చేయండి.",
    "पूरी तारीख समझ नहीं आई। दिन, महीने का नाम और चार अंकों का साल एक साथ बोलें, या DD-MM-YYYY में लिखें।",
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
  return msg("name", lang);
}
function normalized(text: string) {
  return digits(text)
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/u, "")
    .trim();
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
const newPatient = [
  "new patient",
  "i am a new patient",
  "i am new patient",
  "i am a first time patient",
  "i'm a new patient",
  "i am new",
  "కొత్త రోగి",
  "నేను కొత్త రోగిని",
  "नया मरीज",
  "नया मरीज़",
  "मैं नया मरीज हूँ",
  "मैं नया मरीज हूं",
];
function isYes(value: string) {
  const clean = value
    .replace(/[.,!।]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return (
    yes.includes(clean) ||
    [
      "yes yes",
      "confirm confirm",
      "yes book it",
      "yes please book it",
      "అవును అవును",
      "हाँ हाँ",
      "हां हां",
    ].includes(clean)
  );
}
export function bookingIdentityStep(state: State) {
  return [
    "name",
    "phone",
    "birth",
    "newName",
    "newPhone",
    "newBirth",
    "newConfirm",
    "registrationUncertain",
  ].includes(state.step);
}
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
  if (state.step === "registrationUncertain")
    return reply(state, msg("registrationUncertain", lang));
  if (state.step === "staff" || !w.clinic) return staff();
  if (["name", "phone", "birth"].includes(state.step) && newPatient.includes(value))
    return reply({ step: "newName" }, msg("newName", lang));
  const today = clinicDate(now, w.clinic.timezone);
  if (!today) return staff();
  const doctors = w.practitioners
    .filter((d) => d.isActive && d.isBookable)
    .map(({ id, name }) => ({ id, name }));
  const chooseDoctor = (patientId: string, registered?: Reply["registeredPatient"]): Reply => {
    if (!doctors.length)
      return { ...staff(), ...(registered ? { registeredPatient: registered } : {}) };
    const next = { step: "doctor", patientId, doctors, offset: 0 } as const;
    return {
      state: next,
      message: (registered ? msg("registered", lang) + " " : "") + doctorPrompt(next, lang),
      ...(registered ? { registeredPatient: registered } : {}),
    };
  };
  const inputName = () => {
    const name = text
      .normalize("NFKC")
      .trim()
      .replace(
        /^(?:my name is|the patient(?:'s|’s) name is|patient name is|నా పేరు|मेरा नाम)\s*:?\s+/iu,
        "",
      )
      .replace(/[.!?।]+$/u, "")
      .replace(/\s+/gu, " ")
      .trim();
    return bookingIdentitySchema.shape.name.safeParse(name);
  };
  switch (state.step) {
    case "name": {
      const name = inputName();
      if (!name.success) return reply(state, msg("name", lang));
      return reply(
        { step: "phone", name: name.data, attempts: state.attempts ?? 0 },
        msg("phone", lang),
      );
    }
    case "newName": {
      const nameInput = inputName();
      if (!nameInput.success) return reply(state, msg("newName", lang));
      const name = nameInput.data;
      return reply({ step: "newPhone", name }, msg("newPhone", lang));
    }
    case "newPhone": {
      const phone = parseSpokenPhone(text);
      return phone
        ? reply({ step: "newBirth", name: state.name, phone }, msg("birth", lang))
        : reply(state, msg("newPhone", lang));
    }
    case "newBirth": {
      const birthDate = parseBookingDate(text);
      if (!birthDate || birthDate > today || birthDate < "1900-01-01")
        return reply(state, msg("birthRetry", lang));
      return reply(
        { step: "newConfirm", name: state.name, phone: state.phone, birthDate },
        msg("newConfirm", lang),
      );
    }
    case "newConfirm": {
      if (no.includes(value)) return reply({ step: "newName" }, msg("newName", lang));
      if (!isYes(value)) return reply(state, msg("newConfirm", lang));
      const input = patientRegistrationSchema.safeParse({
        organizationId: w.organization.id,
        name: state.name,
        phone: state.phone,
        birthDate: state.birthDate,
      });
      if (!input.success) return staff();
      try {
        const result = await services.register(input.data);
        if (!result.ok)
          return reply({ step: "registrationUncertain" }, msg("registrationUncertain", lang));
        return chooseDoctor(result.patientId, {
          id: result.patientId,
          recordNumber: result.recordNumber,
          name: state.name,
          phone: state.phone,
          birthDate: state.birthDate,
        });
      } catch {
        return reply({ step: "registrationUncertain" }, msg("registrationUncertain", lang));
      }
    }
    case "phone": {
      const phone = parseSpokenPhone(text);
      return phone
        ? reply(
            { step: "birth", name: state.name, phone, attempts: state.attempts ?? 0 },
            msg("birth", lang),
          )
        : reply(state, msg("phone", lang));
    }
    case "birth": {
      const birthDate = parseBookingDate(text);
      if (!birthDate || birthDate > today || birthDate < "1900-01-01")
        return reply(state, msg("birthRetry", lang));
      try {
        const result = await services.identify({
          organizationId: w.organization.id,
          name: state.name,
          phone: state.phone,
          birthDate,
        });
        if (!result.ok) {
          const attempts = (state.attempts ?? 0) + 1;
          return attempts >= 3
            ? staff()
            : reply({ step: "name", attempts }, msg("identityRetry", lang));
        }
        return chooseDoctor(result.patientId);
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
      if (!isYes(value))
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
