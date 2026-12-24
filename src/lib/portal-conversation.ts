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
      "हमारी लिस्ट में उसी दिन इसी डॉक्टर के साथ एक अपॉइंटमेंट पहले से है। एक और चाहिए तभी कन्फर्म कीजिए। ",
    Telugu:
      "ఆ రోజు అదే డాక్టర్‌తో ఇప్పటికే అపాయింట్‌మెంట్ ఉంది. ఇంకోటి కావాలంటేనే కన్ఫర్మ్ చేయండి. ",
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
    "పేషెంట్ పూర్తి పేరు రిజిస్టర్ చేసినట్లుగా చెప్పండి లేదా టైప్ చేయండి. మొదటిసారి అయితే ‘కొత్త పేషెంట్’ అనండి.",
    "पेशेंट का पूरा नाम बताइए या टाइप कीजिए, जैसा रजिस्ट्रेशन में है। पहली बार आ रहे हैं तो ‘नया पेशेंट’ कहिए।",
  ],
  phone: [
    "Please say or type the registered phone number. For a new patient, say new patient or choose Book with staff.",
    "రిజిస్టర్ చేసిన ఫోన్ నంబర్ చెప్పండి లేదా టైప్ చేయండి. మొదటిసారి అయితే ‘కొత్త పేషెంట్’ అనండి. స్టాఫ్ హెల్ప్ కూడా తీసుకోవచ్చు.",
    "रजिस्टर्ड फोन नंबर बताइए या टाइप कीजिए। पहली बार आ रहे हैं तो ‘नया पेशेंट’ कहिए। आप स्टाफ की मदद भी ले सकते हैं।",
  ],
  newName: [
    "I can register a new fictional patient. Say or type the full name.",
    "కొత్త పేషెంట్ రిజిస్ట్రేషన్ చేద్దాం. టెస్ట్ కోసం కల్పిత పూర్తి పేరు చెప్పండి లేదా టైప్ చేయండి.",
    "चलिए, नए पेशेंट का रजिस्ट्रेशन करते हैं। टेस्ट के लिए कोई काल्पनिक पूरा नाम बताइए या टाइप कीजिए।",
  ],
  newPhone: [
    "Say or type the new patient's phone number. Include the country code for international numbers.",
    "పేషెంట్ ఫోన్ నంబర్ చెప్పండి లేదా టైప్ చేయండి. ఇంటర్నేషనల్ నంబర్ అయితే కంట్రీ కోడ్ కూడా చెప్పండి.",
    "पेशेंट का फोन नंबर बताइए या टाइप कीजिए। इंटरनेशनल नंबर हो तो कंट्री कोड भी बताइए।",
  ],
  phoneRetry: [
    "I couldn't recognise a complete phone number. Say the digits individually in one turn, or type a 10-digit Indian number or an international number starting with plus and its country code. For a new patient, say new patient.",
    "నంబర్ పూర్తిగా వినిపించలేదు. ఒక్కో అంకె నెమ్మదిగా చెప్పండి లేదా పూర్తి నంబర్ టైప్ చేయండి. మొదటిసారి అయితే ‘కొత్త పేషెంట్’ అనండి.",
    "पूरा नंबर समझ नहीं आया। एक-एक अंक धीरे से बोलिए या पूरा नंबर टाइप कीजिए। पहली बार आ रहे हैं तो ‘नया पेशेंट’ कहिए।",
  ],
  newPhoneRetry: [
    "I couldn't recognise a complete phone number. Say the digits individually in one turn, or type a 10-digit Indian number or an international number starting with plus and its country code.",
    "నంబర్ పూర్తిగా వినిపించలేదు. ఒక్కో అంకె నెమ్మదిగా చెప్పండి లేదా పూర్తి నంబర్ టైప్ చేయండి.",
    "पूरा नंबर समझ नहीं आया। एक-एक अंक धीरे से बोलिए या पूरा नंबर टाइप कीजिए।",
  ],
  newConfirm: [
    "Review the registration details shown on screen. Say confirm to register, or no to enter them again. No record has been created yet.",
    "స్క్రీన్ మీద డీటెయిల్స్ చెక్ చేయండి. రిజిస్టర్ చేయాలంటే ‘కన్ఫర్మ్’ అనండి. మార్చాలంటే ‘కాదు’ అనండి. ఇంకా రిజిస్టర్ కాలేదు.",
    "स्क्रीन पर डिटेल्स देख लीजिए। रजिस्टर करने के लिए ‘कन्फर्म’ कहिए। कुछ बदलना हो तो ‘नहीं’ कहिए। अभी रजिस्ट्रेशन नहीं हुआ है।",
  ],
  registered: [
    "Patient registered. Registration review is still pending. You can now select a doctor.",
    "పేషెంట్ రిజిస్ట్రేషన్ అయింది. స్టాఫ్ ఇంకా చెక్ చేయాలి.",
    "पेशेंट का रजिस्ट्रेशन हो गया है। स्टाफ का रिव्यू अभी बाकी है।",
  ],
  registrationUncertain: [
    "Registration was not confirmed. Ask staff to check the patient directory before trying again.",
    "రిజిస్ట్రేషన్ అయిందో లేదో తెలియలేదు. మళ్లీ ట్రై చేసే ముందు పేషెంట్ లిస్ట్ చెక్ చేయమని స్టాఫ్‌ని అడగండి.",
    "रजिस्ट्रेशन हुआ या नहीं, पता नहीं चल पाया। दोबारा कोशिश करने से पहले स्टाफ से पेशेंट लिस्ट चेक करवा लें।",
  ],
  identityRetry: [
    "I couldn't match those details. Please try the registered full name, phone number and date of birth again, or choose Book with staff.",
    "డీటెయిల్స్ మ్యాచ్ కాలేదు. రిజిస్టర్ చేసిన పూర్తి పేరు, ఫోన్ నంబర్, పుట్టిన తేదీ మళ్లీ చెప్పండి లేదా స్టాఫ్ హెల్ప్ తీసుకోండి.",
    "डिटेल्स मैच नहीं हुईं। रजिस्टर्ड पूरा नाम, फोन नंबर और जन्म की तारीख फिर से बताइए या स्टाफ की मदद लीजिए।",
  ],
  birth: [
    "Now give the date of birth in day-month-year format, for example 12-08-2000.",
    "మీ పుట్టిన తేదీ చెప్పండి. ముందు రోజు, తర్వాత నెల, సంవత్సరం. ఉదాహరణకు 12-08-2000.",
    "आपकी जन्म की तारीख क्या है? पहले दिन, फिर महीना और साल बताइए। जैसे 12-08-2000।",
  ],
  birthRetry: [
    "I didn't recognise a complete date. Say the day, month name and four-digit year together, for example twelve August two thousand, or type 12-08-2000.",
    "పుట్టిన తేదీ పూర్తిగా అర్థం కాలేదు. రోజు, నెల పేరు, సంవత్సరం కలిపి చెప్పండి లేదా 12-08-2000 లాగా టైప్ చేయండి.",
    "पूरी तारीख समझ नहीं आई। दिन, महीने का नाम और साल साथ में बोलिए या 12-08-2000 की तरह टाइप कीजिए।",
  ],
  staff: [
    "I couldn't safely match or continue this booking. Please use Book with staff. No appointment has been confirmed.",
    "బుకింగ్ ఇక్కడ కొనసాగించలేకపోతున్నాను. స్టాఫ్ హెల్ప్ తీసుకోండి. అపాయింట్‌మెంట్ కన్ఫర్మ్ కాలేదు.",
    "बुकिंग आगे नहीं बढ़ पा रही है। स्टाफ की मदद लीजिए। अपॉइंटमेंट कन्फर्म नहीं हुआ है।",
  ],
  doctor: [
    "Choose a doctor by number or exact name. Say more for the next options.",
    "లిస్ట్‌లో డాక్టర్ నంబర్ లేదా పూర్తి పేరు చెప్పండి. ఇంకా పేర్లు వినాలంటే ‘ఇంకా’ అనండి.",
    "लिस्ट में डॉक्टर का नंबर या पूरा नाम बताइए। बाकी नाम सुनने के लिए ‘और’ कहिए।",
  ],
  date: [
    "Which date? Say today, tomorrow, or enter a date as DD-MM-YYYY.",
    "ఏ రోజుకి కావాలి? ‘ఈరోజు’, ‘రేపు’ అని చెప్పండి లేదా రోజు-నెల-సంవత్సరం టైప్ చేయండి.",
    "किस दिन का अपॉइंटमेंट चाहिए? ‘आज’ या ‘कल’ कहिए या दिन-महीना-साल टाइप कीजिए।",
  ],
  unavailable: [
    "No available time was found for that date. Choose another date.",
    "ఆ రోజు ఖాళీ స్లాట్స్ లేవు. ఇంకో తేదీ చెప్పగలరా?",
    "उस दिन कोई स्लॉट खाली नहीं है। कोई और तारीख बताइए।",
  ],
  slot: [
    "Choose a listed time by its number or 24-hour time. Say more for additional times.",
    "స్లాట్ నంబర్ లేదా టైమ్ చెప్పండి. ఇంకా స్లాట్స్ వినాలంటే ‘ఇంకా’ అనండి.",
    "स्लॉट का नंबर या टाइम बताइए। बाकी स्लॉट सुनने के लिए ‘और’ कहिए।",
  ],
  confirm: [
    "Say confirm or yes to book; say no to choose another date. Nothing is booked yet.",
    "ఇంకా బుక్ కాలేదు. బుక్ చేయాలంటే ‘అవును’ లేదా ‘కన్ఫర్మ్’ అనండి. తేదీ మార్చాలంటే ‘కాదు’ అనండి.",
    "अभी बुकिंग नहीं हुई है। बुक करने के लिए ‘कन्फर्म’ कहिए। तारीख बदलने के लिए ‘नहीं’ कहिए।",
  ],
  booked: [
    "Your appointment has been booked successfully.",
    "మీ అపాయింట్‌మెంట్ బుక్ అయింది.",
    "आपका अपॉइंटमेंट बुक हो गया है।",
  ],
  uncertain: [
    "Booking could not be confirmed. Ask staff to check the appointments list before attempting another booking.",
    "బుకింగ్ కన్ఫర్మ్ అయిందో లేదో తెలియలేదు. మళ్లీ ట్రై చేసే ముందు స్టాఫ్‌తో అపాయింట్‌మెంట్స్ లిస్ట్ చెక్ చేయించండి.",
    "बुकिंग हुई या नहीं, पता नहीं चल पाया। दोबारा कोशिश करने से पहले स्टाफ से अपॉइंटमेंट लिस्ट चेक करवा लें।",
  ],
  retry: [
    "That time could not be booked. Choose another date or ask staff.",
    "ఆ స్లాట్ బుక్ కాలేదు. ఇంకో తేదీ చెప్పండి లేదా స్టాఫ్ హెల్ప్ తీసుకోండి.",
    "वो स्लॉट बुक नहीं हुआ। कोई और तारीख बताइए या स्टाफ की मदद लीजिए।",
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
  "కన్ఫర్మ్",
  "కన్ఫామ్",
  "కన్ఫర్మ్ చేయండి",
  "कन्फर्म",
  "कंफर्म",
  "कन्फर्म करें",
  "जी हाँ",
  "जी हां",
  "हाँ सही है",
  "హా కన్ఫర్మ్",
  "yes please",
  "అవును",
  "నిర్ధారించండి",
  "हाँ",
  "हां",
  "पुष्टि करें",
];
const no = ["no", "no thanks", "కాదు", "లేదు", "नहीं", "नही"];
const more = ["ఇంకా", "more", "next", "మరిన్ని", "और", "अगला"];
const newPatient = [
  "new patient",
  "నేను న్యూ పేషెంట్ ని",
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
  "main new patient hoon",
  "main new patient hun",
  "main naya patient hoon",
  "main nayi patient hoon",
  "kotha rogi",
  "kotta rogi",
  "nenu kotha patient",
  "nenu kotta patient",
  "న్యూ పేషెంట్",
  "నేను న్యూ పేషెంట్",
  "నేను న్యూ పేషెంట్ని",
  "నేను కొత్త పేషెంట్ ని",
  "నేను new patient ని",
  "nenu new patient ni",
  "nenu new patient",
  "new patient ni",
  "न्यू पेशेंट",
  "मैं न्यू पेशेंट हूँ",
  "मैं न्यू पेशेंट हूं",
  "मैं नया पेशेंट हूं",
  "मैं नई पेशेंट हूं",
  "मैं new patient हूं",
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
        "ఆ రోజు స్లాట్స్ చెక్ చేయాలంటే ‘అవును’ అనండి లేదా ఇంకో తేదీ చెప్పండి. టైమ్ ఏదైనా సరే అయితే ‘ఏ సమయమైనా’ అనండి.",
      Hindi:
        "इस तारीख के स्लॉट देखने के लिए ‘हाँ’ कहिए या दूसरी तारीख बताइए। कोई भी टाइम चलेगा तो ‘किसी भी समय’ कहिए।",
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

// Keep shorthand dates out of birth-date and identity parsing.
function visitDate(text: string, today: string, allowDay: boolean) {
  const clean = normalized(text)
    .replace(/^(?:నాకు|मुझे|i want|on) /u, "")
    .replace(/ (?:కావాలి|को(?: अपॉइंटमेंट चाहिए)?|चाहिए)$/u, "")
    .replace(/(\d)(?:th|st|nd|rd)\b/u, "$1");
  const full = parseBookingDate(clean);
  if (full) return full;
  if (allowDay && /^\d{1,2}$/.test(clean))
    return parseBookingDate(today.slice(0, 8) + clean.padStart(2, "0"));
  if (!/^\d{1,2} [\p{L}\p{M}]+$/u.test(clean)) return "";
  const year = Number(today.slice(0, 4));
  const candidate = parseBookingDate(clean + " " + year);
  return candidate && candidate.slice(5, 7) < today.slice(5, 7)
    ? parseBookingDate(clean + " " + (year + 1))
    : candidate;
}
function clockRequest(text: string, allowBare: boolean) {
  const s = normalized(text)
    .replace(/^(?:at|मुझे|నాకు) /u, "")
    .replace(/ (?:का स्लॉट चाहिए|కావాలి)$/u, "");
  const m =
    /^(?:(दोपहर|शाम|सुबह|మధ్యాహ్నం|ఉదయం|సాయంత్రం) )?(\d{1,2})(?::([0-5]\d))? *(am|pm|గంటలకు|बजे|o clock)?$/u.exec(
      s,
    );
  if (!m || (!allowBare && !m[1] && !m[3] && !m[4])) return;
  const hour = Number(m[2]);
  const suffix = m[1] || m[4] || "";
  if (hour > 23 || (suffix && (hour > 12 || hour === 0))) return;
  const pm = ["दोपहर", "शाम", "మధ్యాహ్నం", "సాయంత్రం", "pm"].includes(suffix);
  const am = ["ఉదయం", "सुबह", "am"].includes(suffix);
  const hours = pm
    ? [(hour % 12) + 12]
    : am
      ? [hour % 12]
      : hour > 0 && hour < 12 && !m[3] && !m[2]!.startsWith("0")
        ? [hour, hour + 12]
        : [hour];
  return hours.map((h) => String(h).padStart(2, "0") + ":" + (m[3] ?? "00"));
}
function matchDoctor(text: string, state: Extract<State, { step: "doctor" }>) {
  const input = commandText(text)
    .replace(/^(?:i want to see |मुझे |నాకు )/u, "")
    .replace(/(?: से मिलना है| గారిని కలవాలి)$/u, "");
  const combined = /^(\d+) (.+)$/u.exec(input);
  const short = (s: string) => s.replace(/^(?:dr|doctor|डॉक्टर|డాక్టర్) /u, "");
  const aliases: Record<string, string> = {
    "एलिना मार्श": "elena marsh",
    "एलेना मार्श": "elena marsh",
    "ఎలెనా మార్ష్": "elena marsh",
    "ఎలీనా మార్ష్": "elena marsh",
    "फ्रेया लिंडक्विस्ट": "freya lindqvist",
    "ఫ్రేయా లిండ్క్విస్ట్": "freya lindqvist",
    "हाना कोबायाशी": "hana kobayashi",
    "హానా కొబయాషి": "hana kobayashi",
    "मिगेल सांतोस": "miguel santos",
    "మిగెల్ శాంటోస్": "miguel santos",
  };
  const name = short(combined?.[2] ?? input);
  const found = state.doctors.filter(
    (d) => short(commandText(d.name)) === (Object.hasOwn(aliases, name) ? aliases[name] : name),
  );
  const index = choice(combined?.[1] ?? text);
  const numbered = index >= 0 && index < pageSize ? state.doctors[state.offset + index] : undefined;
  if (combined) return found.length === 1 && numbered === found[0] ? numbered : undefined;
  return numbered ?? (found.length === 1 ? found[0] : undefined);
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
      "i want another doctor",
      "i will see another doctor",
      "can i see another doctor",
      "दूसरे डॉक्टर से मिलना है",
      "मुझे दूसरे डॉक्टर से मिलना है",
      "मुझे डॉक्टर चेंज करना है",
      "mujhe doctor change karna hai",
      "naaku vere doctor kavali",
      "నాకు వేరే డాక్టర్ కావాలి",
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
    if (
      differentTime ||
      correction ||
      (state.step === "confirm" && (visitDate(text, today, false) || clockRequest(text, false)))
    ) {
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
  // Reject dialogue in both identity paths, including old pending registrations.
  const isDialogue = (raw: string) => {
    const s = raw
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\u200c\u200d]/gu, "")
      .replace(/[\p{P}\p{S}]/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
    return (
      /^(?:i (?:want|need|would|am looking)|can (?:i|you)|could (?:i|you)|please (?:call|book|connect|transfer)|talk to|speak to|when is|what is|where is|मुझे |मुझको |क्या |मैं चाहता |मैं चाहती |నాకు |నేను మాట్లాడ|mujhe |naaku |naku )/u.test(
        s,
      ) ||
      /(?:^| )(?:से बात|बात करन[ाी]|अपॉइंटमेंट|మాట్లాడాలి|కావాలి|అపాయింట్మెంట్|baat karni|baat karna|matladali|appointment|call me back|book a visit)(?: |$)/u.test(
        s,
      )
    );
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
    return bookingIdentitySchema.shape.name.safeParse(isDialogue(name) ? undefined : name);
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
      if (isDialogue(state.name)) return reply({ step: "newName" }, msg("newName", lang));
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
      const doctor = matchDoctor(text, state);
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
      const clocks = clockRequest(text, false);
      const date =
        fresh.date ||
        visitDate(text, today, true) ||
        (isYes(value) || anyTime || clocks || fresh.period ? state.preference?.date : undefined);
      const period = anyTime || clocks ? undefined : (fresh.period ?? state.preference?.period);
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
        const slots = clocks
          ? available.filter((s) => clocks.includes(s.label))
          : period
            ? available.filter((s) => inPeriod(s, period))
            : available;
        if (clocks && !slots.length)
          return reply(
            proposed,
            {
              English: "That time isn't available. Try another time or say any time.",
              Telugu: "ఆ టైమ్‌కి స్లాట్ లేదు. ఇంకో టైమ్ చెప్పండి లేదా ‘ఏ సమయమైనా’ అనండి.",
              Hindi: "उस टाइम पर स्लॉट नहीं है। दूसरा टाइम बताइए या ‘किसी भी समय’ कहिए।",
            }[lang],
          );
        if (!slots.length) {
          const unavailable =
            available.length && period
              ? {
                  English: "No available times match your preferred time of day.",
                  Telugu: "మీరు అడిగిన టైమ్‌లో ఖాళీ స్లాట్స్ లేవు.",
                  Hindi: "आपके बताए टाइम पर कोई स्लॉट खाली नहीं है।",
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
        (fresh.period && !clockRequest(text, false)) ||
        visitDate(text, today, false) ||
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
      const clocks = clockRequest(text, true);
      const matches = state.slots.filter((s) => clocks?.includes(s.label));
      const slot =
        index >= 0 && index < pageSize
          ? state.slots[state.offset + index]
          : matches.length === 1
            ? matches[0]
            : undefined;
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
