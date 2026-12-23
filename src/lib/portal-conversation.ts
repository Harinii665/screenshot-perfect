import { z } from "zod";
import { sameDayPatientAppointments } from "./portal-loaded-appointments";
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
import { classifyReceptionInput, hoursReply, type DemoIntent, type Language } from "./receptionist";
import {
  dayTerms,
  periodTerms,
  requestedTime,
  socialReply,
  skipReceptionModel,
} from "./reception-phrases";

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
type TimePreference = "morning" | "afternoon" | "evening";
type BookingPreference = { date?: string; period?: TimePreference };
type State = (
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
  | { step: "staff" | "done" | "uncertain" }
) & { preference?: BookingPreference };
function confirmationWarning(
  w: PortalWorkspace,
  patientId: string,
  doctorId: string,
  date: string,
  lang: Language,
) {
  if (
    !w.clinic ||
    !sameDayPatientAppointments(w.appointments ?? [], patientId, date, w.clinic.timezone).some(
      (a) => a.practitionerId === doctorId,
    )
  )
    return "";
  const warning: Record<Language, string> = {
    English:
      "Our loaded records already show an appointment with this doctor on this date. Confirm only if you need an additional visit. ",
    Hindi:
      "हमारे उपलब्ध रिकॉर्ड में इस तारीख को इस डॉक्टर के साथ पहले से अपॉइंटमेंट है। अतिरिक्त अपॉइंटमेंट चाहिए तभी पुष्टि करें। ",
    Telugu:
      "మా వద్ద ఉన్న రికార్డులలో ఈ తేదీన ఈ వైద్యునితో ఇప్పటికే అపాయింట్‌మెంట్ ఉంది. అదనపు అపాయింట్‌మెంట్ అవసరమైతే మాత్రమే నిర్ధారించండి. ",
  };
  return warning[lang];
}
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
  phoneRetry: [
    "I couldn't recognise a complete phone number. Say the digits individually in one turn, or type a 10-digit Indian number or an international number starting with plus and its country code. For a new patient, say new patient.",
    "పూర్తి ఫోన్ నంబర్ గుర్తించలేకపోయాను. అంకెలను ఒక్కొక్కటిగా ఒకేసారి చెప్పండి లేదా పూర్తి నంబర్ టైప్ చేయండి. కొత్త రోగి అయితే కొత్త రోగి అని చెప్పండి.",
    "पूरा फोन नंबर समझ नहीं आया। सभी अंक एक साथ अलग-अलग बोलें या पूरा नंबर देश कोड के साथ लिखें। नए मरीज के लिए नया मरीज बोलें।",
  ],
  newPhoneRetry: [
    "I couldn't recognise a complete phone number. Say the digits individually in one turn, or type a 10-digit Indian number or an international number starting with plus and its country code.",
    "పూర్తి ఫోన్ నంబర్ గుర్తించలేకపోయాను. అంకెలను ఒక్కొక్కటిగా ఒకేసారి చెప్పండి లేదా పూర్తి నంబర్ టైప్ చేయండి.",
    "पूरा फोन नंबर समझ नहीं आया। सभी अंक एक साथ अलग-अलग बोलें या पूरा नंबर देश कोड के साथ लिखें।",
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
/** Exact, author-written prompts only. Never prepare patient details, dynamic slots or confirmations. */
export function nextBookingVoicePrompt(text: string, lang: Language): string | undefined {
  if (text === msg("name", lang)) return msg("phone", lang);
  if (text === msg("newName", lang)) return msg("newPhone", lang);
  if (text === msg("phone", lang) || text === msg("newPhone", lang)) return msg("birth", lang);
  return undefined;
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
  const v = normalized(text)
    .replace(/^(?:option|number|the|नंबर|नम्बर|నంబర్)\s+/u, "")
    .replace(/ please$/u, "")
    .replace(/^(first|second|third|fourth) (?:one|option)$/u, "$1");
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
  "new patients",
  "i am a new patient here",
  "i m a new patient",
  "i m new patient",
  "i have not registered before",
  "i haven t registered before",
  "first time patient",
  "first visit",
  "this is my first visit",
  "i am new to this hospital",
  "naya mareez",
  "naya patient",
  "main naya patient hoon",
  "main nayi patient hoon",
  "kotha rogi",
  "kotta rogi",
  "nenu kotha patient",
  "nenu kotta patient",
  "కొత్త రోగి",
  "నేను కొత్త రోగిని",
  "కొత్త పేషెంట్",
  "నేను కొత్త పేషెంట్",
  "నేను కొత్త పేషెంట్‌ని",
  "नया मरीज",
  "नया मरीज़",
  "मैं नया मरीज हूँ",
  "मैं नया मरीज हूं",
  "नई मरीज",
  "नया पेशेंट",
  "नई पेशेंट",
  "मैं नई मरीज हूँ",
  "मैं नई मरीज हूं",
  "मैं नया पेशेंट हूँ",
];
function commandText(text: string) {
  return normalized(text)
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/\p{P}+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
const newPatientCommands = new Set(newPatient.map(commandText));
function isNewPatient(text: string) {
  const clean = commandText(text)
    .replace(/^(?:(?:yes|okay|ok|uh|um|well|please) )+/u, "")
    .replace(/(?: please| here)$/u, "");
  return newPatientCommands.has(clean) || /^(new patient)(?: \1)+$/u.test(clean);
}

function hasPhrase(text: string, phrase: string) {
  return (" " + text + " ").includes(" " + phrase + " ");
}
function hasAny(text: string, phrases: readonly string[]) {
  return phrases.some((phrase) => hasPhrase(text, phrase));
}
function preferenceFrom(text: string, today: string): BookingPreference {
  const clean = commandText(text);
  // Ambiguous alternatives and negations must be clarified, not silently selected.
  if (
    hasAny(clean, [
      "not",
      "don t",
      "never",
      "no",
      "or",
      "instead",
      "but",
      "after",
      "before",
      "next",
      "and",
      "और",
      "మరియు",
      "nahi",
      "nahin",
      "ya",
      "vaddu",
      "kaadu",
      "వద్దు",
      "లేదు",
      "cancel",
      "reschedule",
      "नहीं",
      "या",
      "కాదు",
      "లేదా",
    ])
  )
    return {};
  const days = (Object.keys(dayTerms) as (keyof typeof dayTerms)[]).filter((day) =>
    hasAny(clean, dayTerms[day]),
  );
  const periods = (Object.keys(periodTerms) as TimePreference[]).filter((period) =>
    hasAny(clean, periodTerms[period]),
  );
  if (days.length > 1 || periods.length > 1) return {};
  const date =
    days[0] === "today" ? today : days[0] === "tomorrow" ? calendarDayPlus(today, 1) : undefined;
  return { ...(date ? { date } : {}), ...(periods[0] ? { period: periods[0] } : {}) };
}
export function startBooking(text: string, w: PortalWorkspace, now = new Date()): BookingState {
  const today = w.clinic && clinicDate(now, w.clinic.timezone);
  const preference = today ? preferenceFrom(text, today) : {};
  return { step: "name", ...(Object.keys(preference).length ? { preference } : {}) };
}
function periodLabel(period: TimePreference, lang: Language) {
  return periodTerms[period][
    lang === "English" ? 0 : lang === "Hindi" ? periodTerms[period].length - 1 : 1
  ];
}
function datePrompt(preference: BookingPreference | undefined, lang: Language) {
  if (!preference?.date && !preference?.period) return msg("date", lang);
  const detail = [preference.date, preference.period && periodLabel(preference.period, lang)]
    .filter(Boolean)
    .join(" · ");
  if (!preference.date) return detail + ". " + msg("date", lang);
  return (
    detail +
    ". " +
    {
      English:
        "You requested this date. Say yes to check times, or give a different date. Say any time to remove the time-of-day preference.",
      Telugu:
        "ఈ తేదీని కోరారు. సమయాలు చూడటానికి అవును చెప్పండి లేదా మరో తేదీ చెప్పండి. ఏ సమయమైనా అని చెప్పి సమయ ప్రాధాన్యతను తొలగించండి.",
      Hindi:
        "आपने यह तारीख मांगी थी। समय देखने के लिए हाँ बोलें या दूसरी तारीख बताएं। किसी भी समय बोलकर समय की पसंद हटाएं।",
    }[lang]
  );
}
function inPeriod(slot: CandidateSlot, period: TimePreference) {
  const hour = Number(slot.label.slice(0, 2));
  return period === "morning"
    ? hour < 12
    : period === "afternoon"
      ? hour >= 12 && hour < 17
      : hour >= 17;
}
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
function repeatBookingPrompt(state: State, w: PortalWorkspace, lang: Language) {
  switch (state.step) {
    case "doctor":
      return doctorPrompt(state, lang);
    case "date":
      return datePrompt(state.preference, lang);
    case "slot":
      return state.date + " · " + slotPrompt(state, lang);
    case "confirm":
      return (
        state.doctor.name +
        " · " +
        state.date +
        " · " +
        state.slot.label +
        ". " +
        confirmationWarning(w, state.patientId, state.doctor.id, state.date, lang) +
        msg("confirm", lang)
      );
    case "newBirth":
      return msg("birth", lang);
    case "done":
      return msg("booked", lang);
    default:
      return msg(state.step, lang);
  }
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
  const reply = (next: State, message: string): Reply => ({
    state:
      state.preference &&
      !next.preference &&
      !["done", "staff", "uncertain", "registrationUncertain"].includes(next.step)
        ? { ...next, preference: state.preference }
        : next,
    message,
  });
  const staff = () => reply({ step: "staff" }, msg("staff", lang));
  if (state.step === "done") return reply(state, msg("booked", lang));
  if (state.step === "uncertain") return reply(state, msg("uncertain", lang));
  if (state.step === "registrationUncertain")
    return reply(state, msg("registrationUncertain", lang));
  if (state.step === "staff" || !w.clinic) return staff();
  const command = commandText(text);
  const intent = classifyReceptionInput(text, lang);
  const reminder = () => repeatBookingPrompt(state, w, lang);
  // A digression must not be parsed as identity input or confirm a pending write.
  if (intent === "hours" && w.clinic.workingDays && w.clinic.opensAt && w.clinic.closesAt)
    return reply(
      state,
      hoursReply(
        {
          ...w.clinic,
          opens: w.clinic.opensAt,
          closes: w.clinic.closesAt,
          days: w.clinic.workingDays,
          languages: [lang],
          defaultLanguage: lang,
          greetings: { English: "", Telugu: "", Hindi: "" },
        },
        lang,
      ) +
        " " +
        reminder(),
    );
  if (
    intent !== "unknown" ||
    socialReply(text, lang) ||
    [
      "repeat",
      "repeat please",
      "please repeat",
      "say that again",
      "can you repeat that",
      "మళ్ళీ చెప్పండి",
      "మళ్లీ చెప్పండి",
      "malli cheppandi",
      "फिर से बताइए",
      "दोबारा बोलिए",
      "phir se bataiye",
    ].includes(command)
  )
    return reply(state, reminder());
  if (
    bookingIdentityStep(state) &&
    ["start over", "change name", "wrong name", "మళ్లీ మొదలుపెట్టండి", "फिर से शुरू करें"].includes(
      command,
    )
  ) {
    if (state.step.startsWith("new")) return reply({ step: "newName" }, msg("newName", lang));
    const attempts = "attempts" in state ? state.attempts : undefined;
    return reply({ step: "name", ...(attempts ? { attempts } : {}) }, msg("name", lang));
  }
  if (
    [
      "change phone",
      "change phone number",
      "wrong number",
      "wrong phone number",
      "ఫోన్ నంబర్ మార్చండి",
      "फोन नंबर बदलें",
    ].includes(command)
  ) {
    if (state.step === "birth")
      return reply(
        { step: "phone", name: state.name, attempts: state.attempts ?? 0 },
        msg("phone", lang),
      );
    if (state.step === "newBirth" || state.step === "newConfirm")
      return reply({ step: "newPhone", name: state.name }, msg("newPhone", lang));
    return reply(state, reminder());
  }
  if (["name", "phone", "birth"].includes(state.step) && isNewPatient(text))
    return reply({ step: "newName" }, msg("newName", lang));
  const today = clinicDate(now, w.clinic.timezone);
  if (!today) return staff();
  const doctors = w.practitioners
    .filter((d) => d.isActive && d.isBookable)
    .map(({ id, name }) => ({ id, name }));
  const chooseDoctor = (patientId: string, registered?: Reply["registeredPatient"]): Reply => {
    if (!doctors.length)
      return { ...staff(), ...(registered ? { registeredPatient: registered } : {}) };
    const next = {
      step: "doctor",
      patientId,
      doctors,
      offset: 0,
      ...(state.preference ? { preference: state.preference } : {}),
    } as const;
    return {
      state: next,
      message: (registered ? msg("registered", lang) + " " : "") + doctorPrompt(next, lang),
      ...(registered ? { registeredPatient: registered } : {}),
    };
  };
  if (
    [
      "change doctor",
      "another doctor",
      "different doctor",
      "doctor change karo",
      "डॉक्टर बदलें",
      "వేరే డాక్టర్",
      "డాక్టర్ మార్చండి",
      "doctor marchandi",
    ].includes(command)
  )
    return "patientId" in state ? chooseDoctor(state.patientId) : reply(state, reminder());
  if (state.step === "slot" || state.step === "confirm") {
    if (
      ["change date", "different date", "another day", "తేదీ మార్చండి", "तारीख बदलें"].includes(
        command,
      )
    )
      return reply(
        { step: "date", patientId: state.patientId, doctor: state.doctor, preference: {} },
        msg("date", lang),
      );
    const differentTime = [
      "change time",
      "another time",
      "different time",
      "any time",
      "anytime",
      "ఏ సమయమైనా",
      "किसी भी समय",
      "समय बदलें",
      "సమయం మార్చండి",
      "time marchandi",
      "time badlo",
    ].includes(command);
    const correction = requestedTime(text);
    if (differentTime || correction || (state.step === "confirm" && parseBookingDate(text))) {
      return advanceBooking(
        {
          step: "date",
          patientId: state.patientId,
          doctor: state.doctor,
          preference: { ...state.preference, date: state.date },
        },
        differentTime ? "any time" : (correction ?? text),
        lang,
        w,
        services,
        now,
      );
    }
  }
  if (
    (state.step === "name" || state.step === "newName") &&
    (skipReceptionModel(text) || isYes(value) || requestedTime(text))
  )
    return reply(state, reminder());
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
      if (isNewPatient(text)) return reply(state, msg("newName", lang));
      const nameInput = inputName();
      if (!nameInput.success) return reply(state, msg("newName", lang));
      const name = nameInput.data;
      return reply({ step: "newPhone", name }, msg("newPhone", lang));
    }
    case "newPhone": {
      const phone = parseSpokenPhone(text);
      return phone
        ? reply({ step: "newBirth", name: state.name, phone }, msg("birth", lang))
        : reply(state, msg("newPhoneRetry", lang));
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
        : reply(state, msg("phoneRetry", lang));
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
        ? reply(
            { step: "date", patientId: state.patientId, doctor },
            datePrompt(state.preference, lang),
          )
        : reply(state, doctorPrompt(state, lang));
    }
    case "date": {
      const fresh = preferenceFrom(requestedTime(text) ?? text, today);
      const anyTime = ["any time", "anytime", "ఏ సమయమైనా", "किसी भी समय"].includes(
        commandText(text),
      );
      const date =
        fresh.date ||
        parseBookingDate(text) ||
        (isYes(value) || anyTime || fresh.period ? state.preference?.date : undefined);
      const period = anyTime ? undefined : (fresh.period ?? state.preference?.period);
      if (!date && (anyTime || fresh.period)) {
        const preference = period ? { period } : {};
        return reply({ ...state, preference }, datePrompt(preference, lang));
      }
      if (!date || date < today || date > calendarDayPlus(today, 365))
        return reply(state, datePrompt(state.preference, lang));
      const preference = { date, ...(period ? { period } : {}) };
      const proposed = { ...state, preference };
      try {
        const result = await services.availability({
          organizationId: w.organization.id,
          patientId: state.patientId,
          practitionerId: state.doctor.id,
          month: date.slice(0, 7),
        });
        if (!result.ok)
          return reply(proposed, msg("retry", lang) + " " + datePrompt(preference, lang));
        const available =
          result.days
            .find((d) => d.date === date)
            ?.slots.filter((s) => s.available && Date.parse(s.startsAt) > now.getTime()) ?? [];
        const slots = period ? available.filter((s) => inPeriod(s, period)) : available;
        if (!slots.length) {
          const unavailable =
            available.length && period
              ? {
                  English: "No available times match your preferred time of day.",
                  Telugu: "మీరు కోరిన సమయానికి ఖాళీలు లేవు.",
                  Hindi: "आपके पसंदीदा समय में कोई स्लॉट उपलब्ध नहीं है।",
                }[lang]
              : msg("unavailable", lang);
          return reply(proposed, unavailable + " " + datePrompt(preference, lang));
        }
        const next = {
          step: "slot",
          patientId: state.patientId,
          doctor: state.doctor,
          date,
          slots,
          offset: 0,
          preference,
        } as const;
        return reply(
          next,
          (state.preference || fresh.period
            ? date + " · " + (period ? periodLabel(period, lang) + ". " : "")
            : "") + slotPrompt(next, lang),
        );
      } catch {
        return reply(proposed, msg("retry", lang) + " " + datePrompt(preference, lang));
      }
    }
    case "slot": {
      const fresh = preferenceFrom(requestedTime(text) ?? text, today);
      if (
        fresh.date ||
        fresh.period ||
        parseBookingDate(text) ||
        ["any time", "anytime", "ఏ సమయమైనా", "किसी भी समय"].includes(commandText(text))
      ) {
        return advanceBooking(
          {
            step: "date",
            patientId: state.patientId,
            doctor: state.doctor,
            preference: { date: state.date, ...state.preference },
          },
          text,
          lang,
          w,
          services,
          now,
        );
      }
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
        state.doctor.name +
          " · " +
          state.date +
          " · " +
          slot.label +
          ". " +
          confirmationWarning(w, state.patientId, state.doctor.id, state.date, lang) +
          msg("confirm", lang),
      );
    }
    case "confirm": {
      const back = { step: "date", patientId: state.patientId, doctor: state.doctor } as const;
      if (no.includes(value)) return reply({ ...back, preference: {} }, msg("date", lang));
      if (!isYes(value)) return reply(state, reminder());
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
