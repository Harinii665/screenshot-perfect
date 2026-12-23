import { naturalRequest, skipReceptionModel, socialReply } from "./reception-phrases";

export type RoutingMode = "hybrid" | "ai" | "human";
export type Language = "English" | "Telugu" | "Hindi";
export type Scenario = "normal" | "busy" | "closed";
export type CallStatus = "ringing" | "ai" | "human" | "transfer" | "callback" | "completed" | "missed";

export const receptionLanguages: Language[] = ["English", "Telugu", "Hindi"];
export const workingDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export interface ClinicProfile {
  name: string;
  opens: string;
  closes: string;
  days: number[];
  languages: Language[];
  defaultLanguage: Language;
  greetings: Record<Language, string>;
}
export const defaultClinicProfile: ClinicProfile = {
  name: "Northfield Hospital", opens: "09:00", closes: "17:00",
  days: [1, 2, 3, 4, 5], languages: [...receptionLanguages], defaultLanguage: "English",
  greetings: { English: "", Telugu: "", Hindi: "" },
};
export function validClinicProfile(profile: ClinicProfile): boolean {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  return !!profile.name.trim() && profile.name.length <= 80 &&
    time.test(profile.opens) && time.test(profile.closes) && profile.opens < profile.closes &&
    profile.days.length > 0 && profile.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
    profile.languages.length > 0 && profile.languages.every(lang => receptionLanguages.includes(lang)) &&
    profile.languages.includes(profile.defaultLanguage) &&
    receptionLanguages.every(lang => profile.greetings[lang].length <= 300);
}
export function clinicIsOpen(profile: ClinicProfile, now: Date): boolean {
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return profile.days.includes(now.getDay()) && time >= profile.opens && time < profile.closes;
}
export interface ReceptionSettings {
  profile: ClinicProfile;
  mode: RoutingMode;
  timeout: number;
  overflow: boolean;
  afterHours: boolean;
  languageSwitch: boolean;
  handover: boolean;
  callback: boolean;
}
export const defaultReceptionSettings: ReceptionSettings = {
  profile: defaultClinicProfile,
  mode: "hybrid", timeout: 25, overflow: true, afterHours: true,
  languageSwitch: true, handover: true, callback: true,
};
export interface DemoCall {
  id: string;
  started: number;
  deadline: number;
  status: CallStatus;
  language: Language;
  aiHandled: boolean;
  humanHandled: boolean;
  transferRequested: boolean;
  scenario: Scenario;
  settings: ReceptionSettings;
  ended?: number;
  restoredSummary?: ReceptionSummary;
  bookingRequested?: boolean;
  bookingId?: string;
  bookingUncertain?: boolean;
  messages: { speaker: "Caller" | "AI"; text: string; language: Language; intent?: DemoIntent }[];
}
export const terminal = (status: CallStatus) => ["callback", "completed", "missed"].includes(status);

function localizedClinicName(profile: ClinicProfile, language: Language): string {
  const name = profile.name.trim();
  return name === "Northfield Hospital" && language !== "English"
    ? language === "Telugu" ? "నార్త్‌ఫీల్డ్ ఆసుపత్రి" : "नॉर्थफील्ड अस्पताल" : name;
}
export function greetingFor(profile: ClinicProfile, language: Language): string {
  const localized = localizedClinicName(profile, language);
  const custom = profile.greetings[language].trim();
  if (custom) return custom.replaceAll("{clinic}", localized);
  return {
    English: `Hello! Thank you for calling ${localized}. I'm Sevanya, your virtual receptionist. How may I assist you?`,
    Telugu: `నమస్కారం! ${localized}కు ఫోన్ చేసినందుకు ధన్యవాదాలు. నేను సేవన్య, మీ వర్చువల్ రిసెప్షనిస్ట్‌ని. మీకు ఎలా సహాయపడగలను?`,
    Hindi: `नमस्कार! ${localized} में कॉल करने के लिए धन्यवाद। मैं सेवान्या, आपकी वर्चुअल रिसेप्शनिस्ट हूँ। मैं आपकी कैसे मदद कर सकती हूँ?`,
  }[language];
}
const dayNames: Record<Language, readonly string[]> = {
  English: workingDays,
  Telugu: ["ఆదివారం", "సోమవారం", "మంగళవారం", "బుధవారం", "గురువారం", "శుక్రవారం", "శనివారం"],
  Hindi: ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
};
function englishHour(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const h = hour ?? 0;
  return `${h % 12 || 12}${minute ? ":" + String(minute).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`;
}
function localHour(time: string, language: "Telugu" | "Hindi"): string {
  const [hour, minute] = time.split(":").map(Number);
  const h = hour ?? 0;
  const clock = String(h % 12 || 12) + (minute ? ":" + String(minute).padStart(2, "0") : "");
  const period = h < 12 ? (language === "Telugu" ? "ఉదయం" : "सुबह")
    : h < 16 ? (language === "Telugu" ? "మధ్యాహ్నం" : "दोपहर")
    : h < 20 ? (language === "Telugu" ? "సాయంత్రం" : "शाम")
    : (language === "Telugu" ? "రాత్రి" : "रात");
  return language === "Telugu" ? period + " " + clock + " గంటల" : period + " " + clock + " बजे";
}
export function hoursReply(profile: ClinicProfile, language: Language): string {
  const name = localizedClinicName(profile, language);
  const indices = [...new Set(profile.days)].sort((a, b) => a - b);
  const names = indices.map(day => dayNames[language][day]);
  const consecutive = indices.length >= 3 && indices.every((day, i) => i === 0 || day === (indices[i-1] ?? -2) + 1);
  const days = consecutive ? names[0] + ({English: " to ", Telugu: " నుంచి ", Hindi: " से "}[language]) + names.at(-1) : names.join(", ");
  return {
    English: `${profile.name} demo reception is open ${englishHour(profile.opens)} to ${englishHour(profile.closes)} on ${days}.`,
    Telugu: `${name} రిసెప్షన్ ${days}${consecutive ? " వరకు" : " రోజుల్లో"}, ${localHour(profile.opens, "Telugu")} నుంచి ${localHour(profile.closes, "Telugu")} వరకు తెరిచి ఉంటుంది.`,
    Hindi: `${name} का रिसेप्शन ${days}${consecutive ? " तक" : " को"}, ${localHour(profile.opens, "Hindi")} से ${localHour(profile.closes, "Hindi")} तक खुला रहता है।`,
  }[language];
}
const resumeMessages: Record<Language, string> = {
  English: "Thank you for waiting. The receptionist is unavailable. I can continue helping or you can request a callback.",
  Telugu: "వేచి ఉన్నందుకు ధన్యవాదాలు. రిసెప్షనిస్ట్ ప్రస్తుతం అందుబాటులో లేరు. నేను సహాయం కొనసాగించగలను లేదా మీరు తిరిగి కాల్ చేయమని అడగవచ్చు.",
  Hindi: "प्रतीक्षा करने के लिए धन्यवाद। रिसेप्शनिस्ट अभी उपलब्ध नहीं हैं। मैं मदद जारी रख सकती हूँ या आप वापस कॉल करने का अनुरोध कर सकते हैं।",
};

function aiMessage(language: Language, text: string): DemoCall["messages"][number] {
  return { speaker: "AI", language, text };
}

export function startCall(id: string, settings: ReceptionSettings, scenario: Scenario, now: number): DemoCall {
  const profile = settings.profile;
  const language = profile.defaultLanguage;
  const ai = settings.mode !== "human" && (settings.mode === "ai" ||
    (scenario === "busy" && settings.overflow) || (scenario === "closed" && settings.afterHours));
  return {
    id, started: now, deadline: now + settings.timeout * 1000, status: ai ? "ai" : "ringing",
    language, aiHandled: ai, humanHandled: false, transferRequested: false,
    scenario, settings: { ...settings, profile: { ...profile, days: [...profile.days], languages: [...profile.languages], greetings: { ...profile.greetings } } }, messages: ai ? [aiMessage(language, greetingFor(profile, language))] : [],
  };
}

export function tickCall(call: DemoCall, now: number): DemoCall {
  if (now < call.deadline) return call;
  if (call.status === "ringing") {
    if (call.settings.mode === "hybrid") return { ...call, status: "ai", aiHandled: true, messages: [...call.messages, aiMessage(call.language, greetingFor(call.settings.profile, call.language))] };
    return { ...call, status: "missed", ended: now };
  }
  if (call.status === "transfer") return { ...call, status: "ai", messages: [...call.messages, aiMessage(call.language, resumeMessages[call.language])] };
  return call;
}

export function answerCall(call: DemoCall, now: number): DemoCall {
  const current = tickCall(call, now);
  if (current.status !== "ringing" && current.status !== "transfer") return current;
  return { ...current, status: "human", humanHandled: true };
}
export function requestTransfer(call: DemoCall, now: number): DemoCall {
  if (call.status !== "ai" || !call.settings.handover) return call;
  return { ...call, status: "transfer", transferRequested: true, deadline: now + call.settings.timeout * 1000 };
}
export function endCall(call: DemoCall, now: number): DemoCall {
  if (terminal(call.status)) return call;
  return { ...call, status: call.status === "ringing" ? "missed" : "completed", ended: now };
}
export function requestCallback(call: DemoCall, now: number): DemoCall {
  if (call.status !== "ai" || !call.settings.callback) return call;
  return { ...call, status: "callback", ended: now };
}

const demoPhrases: Record<Language, { question: string }> = {
  English: { question: "What are the clinic opening hours?" },
  Telugu: { question: "క్లినిక్ ఎప్పుడు తెరిచి ఉంటుంది?" },
  Hindi: { question: "क्लिनिक कब खुलता है?" },
};
export function sampleConversation(call: DemoCall, language: Language): DemoCall {
  if (call.status !== "ai" || !call.settings.profile.languages.includes(language)) return call;
  const responseLanguage = call.settings.languageSwitch ? language : call.language;
  return { ...call, language: responseLanguage, messages: [...call.messages,
    { speaker: "Caller", text: demoPhrases[language].question, language },
    { speaker: "AI", text: hoursReply(call.settings.profile, responseLanguage), language: responseLanguage },
  ] };
}

// Deliberately small, deterministic administrative vocabulary for a fictional demo.
export type DemoIntent = "hours" | "staff" | "callback" | "booking" | "unknown";
const phrases: Record<Language, Record<Exclude<DemoIntent, "unknown">, string[]>> = {
  English: {
    hours: ["what are the clinic opening hours", "what are your opening hours", "when is the clinic open", "opening hours", "clinic opening hours", "when does the clinic open", "what are the hospital timings", "hospital timings", "what are your timings", "what time does the hospital open", "what are the clinic timings"],
    staff: ["i want to speak to a human", "i want to speak to staff", "please connect me to staff", "talk to a human", "speak to a human", "speak to staff", "connect me to staff", "request staff", "transfer me to a receptionist", "can i speak to a receptionist"],
    booking: ["i want to book an appointment", "book an appointment", "book appointment", "i need an appointment", "schedule an appointment"],
    callback: ["request callback", "please call me back", "call me back", "i want a callback"],
  },
  Telugu: {
    hours: ["క్లినిక్ ఎప్పుడు తెరిచి ఉంటుంది", "క్లినిక్ ఎప్పుడు తెరుస్తారు", "క్లినిక్ సమయాలు", "హాస్పిటల్ టైమింగ్స్ ఏంటి", "హాస్పిటల్ టైమింగ్స్ ఏమిటి", "హాస్పిటల్ టైమింగ్స్", "హాస్పిటల్ సమయాలు ఏంటి", "ఆసుపత్రి సమయాలు ఏమిటి", "మీ క్లినిక్ యొక్క సమయాలు తెలుపుము", "మీ క్లినిక్ యొక్క సమయాలు తెలపండి", "మీ క్లినిక్ సమయాలు చెప్పండి"],
    staff: ["సిబ్బందితో మాట్లాడాలి", "సిబ్బందితో మాట్లాడాలనుకుంటున్నాను", "రిసెప్షనిస్ట్‌తో మాట్లాడాలి"],
    booking: ["నాకు అపాయింట్‌మెంట్ కావాలి", "అపాయింట్‌మెంట్ బుక్ చేయాలి", "అపాయింట్‌మెంట్ బుక్ చేయండి"],
    callback: ["నాకు తిరిగి కాల్ చేయండి", "తిరిగి కాల్ చేయండి"],
  },
  Hindi: {
    hours: ["क्लिनिक कब खुलता है", "क्लिनिक का समय क्या है", "क्लिनिक के खुलने का समय", "अस्पताल का समय क्या है", "अस्पताल कब खुलता है", "अस्पताल की टाइमिंग क्या है"],
    staff: ["मुझे स्टाफ से बात करनी है", "मुझे रिसेप्शनिस्ट से बात करनी है", "कृपया स्टाफ से बात करवाइए"],
    booking: ["मुझे अपॉइंटमेंट बुक करना है", "अपॉइंटमेंट बुक करें", "मुझे अपॉइंटमेंट चाहिए"],
    callback: ["मुझे वापस कॉल करें", "कृपया वापस कॉल करें"],
  },
};
// ASR produces short utterances, variant spellings, and optional joiners in Indic scripts.
// Only match complete, allowlisted administrative phrases; never trigger on arbitrary substrings.
const shortBookingPhrases: Record<Language, string[]> = {
  English: ["appointment", "an appointment", "book appointment please"],
  Hindi: ["अपॉइंटमेंट", "अप्वॉइंटमेंट", "अपॉइंट", "अप्वॉइंट", "अपोइंटमेंट", "अपॉइंटमेन्ट",
    "मुझे अपॉइंटमेंट", "मुझे अप्वॉइंटमेंट", "मुझे अपॉइंट", "मुझे अप्वॉइंट", "मुझे अपोइंटमेंट",
    "मुझे अप्वॉइंटमेंट चाहिए", "अपॉइंटमेंट चाहिए", "अप्वॉइंटमेंट चाहिए", "appointment", "mujhe appointment", "mujhe appointment chahiye"],
  Telugu: ["అపాయింట్‌మెంట్", "అపాయింట్", "అపాయింట్మెంట్", "అపాయింట్మెంట్ కావాలి",
    "నాకు అపాయింట్‌మెంట్", "నాకు అపాయింట్", "నాకు అపాయింట్మెంట్", "నాకు అపాయింట్మెంట్ కావాలి",
    "అపాయింట్‌మెంట్ కావాలి", "appointment", "naaku appointment", "naku appointment kavali"],
};
const shortHoursPhrases: Record<Language, string[]> = {
  English: ["hospital hours", "clinic timings", "timings", "opening time"],
  Hindi: ["अस्पताल की टाइमिंग", "अस्पताल का टाइम", "अस्पताल का समय", "हॉस्पिटल की टाइमिंग", "टाइमिंग", "समय", "hospital timings"],
  Telugu: ["హాస్పిటల్ టైమింగ్", "హాస్పిటల్ టైమింగు", "హాస్పిటల్ టైమ్", "హాస్పిటల్ సమయాలు",
    "ఆసుపత్రి సమయం", "ఆసుపత్రి సమయాలు", "సమయం", "టైమింగ్స్", "టైమింగ్", "hospital timings"],
};
const normalize = (s: string) => s.replace(/[\u200c\u200d]/gu, "").normalize("NFC").toLowerCase().replace(/[\p{P}\p{S}]/gu, " ").replace(/\s+/g, " ").trim();
export function inputLanguage(text: string, selected: Language): Language {
  const telugu = /[\u0c00-\u0c7f]/u.test(text);
  const hindi = /[\u0900-\u097f]/u.test(text);
  if (telugu && !hindi) return "Telugu";
  if (hindi && !telugu) return "Hindi";
  return selected;
}
export function classifyReceptionInput(text: string, language: Language): DemoIntent {
  const normalized = normalize(text);
  if (shortBookingPhrases[language].some(phrase => normalize(phrase) === normalized)) return "booking";
  if (shortHoursPhrases[language].some(phrase => normalize(phrase) === normalized)) return "hours";
  return (["hours", "staff", "callback", "booking"] as const)
    .find(key => phrases[language][key].some(phrase => normalize(phrase) === normalized)) ?? naturalRequest(text);
}
const replies: Record<Language, Record<"staff" | "callback" | "booking" | "unavailable" | "unknown", string>> = {
  English: {
    booking: "I can help with a fictional consultation. Choose a practitioner, date and available time in the booking form, then confirm.",
    staff: "I will request a transfer to the simulated receptionist. Please wait.",
    callback: "Your simulated callback request has been recorded for this session.",
    unavailable: "That option is disabled in this demo clinic's settings.",
    unknown: "I can only demonstrate opening hours, demo appointment booking, staff transfer and callback requests. For anything else, please contact the clinic directly.",
  },
  Telugu: {
    booking: "డెమో అపాయింట్‌మెంట్ కోసం వైద్యుడిని, తేదీని, సమయాన్ని ఎంచుకుని బుకింగ్‌ను నిర్ధారించండి.",
    staff: "డెమో రిసెప్షనిస్ట్‌కు కాల్ బదిలీ చేయడానికి ప్రయత్నిస్తాను.",
    callback: "ఈ డెమో సెషన్‌లో తిరిగి కాల్ చేయాలనే అభ్యర్థన నమోదు చేయబడింది.",
    unavailable: "ఈ డెమో క్లినిక్ సెట్టింగుల్లో ఆ ఎంపిక అందుబాటులో లేదు.",
    unknown: "ఈ డెమోలో క్లినిక్ సమయాలు, డెమో అపాయింట్‌మెంట్లు, సిబ్బందికి బదిలీ, తిరిగి కాల్ అభ్యర్థనలు మాత్రమే చూపగలను. ఇతర విషయాలకు క్లినిక్‌ను నేరుగా సంప్రదించండి.",
  },
  Hindi: {
    booking: "डेमो अपॉइंटमेंट के लिए डॉक्टर, तारीख और समय चुनकर बुकिंग की पुष्टि करें।",
    staff: "मैं डेमो रिसेप्शनिस्ट से संपर्क करने का प्रयास करूँगी। कृपया प्रतीक्षा करें।",
    callback: "इस डेमो सत्र में आपके कॉलबैक का अनुरोध दर्ज हो गया है।",
    unavailable: "डेमो क्लिनिक की सेटिंग में यह विकल्प बंद है।",
    unknown: "इस डेमो में मैं केवल खुलने का समय, डेमो अपॉइंटमेंट, स्टाफ से संपर्क और कॉलबैक दिखा सकती हूँ। अन्य बातों के लिए सीधे क्लिनिक से संपर्क करें।",
  },
};

export function submitReceptionInput(call: DemoCall, raw: string, selected: Language, now: number, inferred?: DemoIntent): DemoCall {
  const text = raw.trim().slice(0, 300);
  if (call.status !== "ai" || !text) return call;
  const language = inputLanguage(text, selected);
  const allowed = call.settings.profile.languages.includes(language);
  const responseLanguage = call.settings.languageSwitch && allowed ? language : call.language;
  const exact = classifyReceptionInput(text, language);
  const intent = !allowed ? "unknown" : exact === "unknown" && !skipReceptionModel(text) ? inferred ?? exact : exact;
  const unsupported: Record<Language, string> = {
    English: "That language is not enabled for this demo clinic. Please choose an available language or request staff.",
    Telugu: "ఈ డెమో క్లినిక్‌లో ఆ భాష అందుబాటులో లేదు. అందుబాటులో ఉన్న భాషను ఎంచుకోండి లేదా సిబ్బందిని అడగండి.",
    Hindi: "इस डेमो क्लिनिक में वह भाषा उपलब्ध नहीं है। उपलब्ध भाषा चुनें या स्टाफ से संपर्क करें।",
  };
  const reply = !allowed ? unsupported[responseLanguage] : intent === "hours" ? hoursReply(call.settings.profile, responseLanguage) :
    (intent === "staff" && !call.settings.handover) || (intent === "callback" && !call.settings.callback)
      ? replies[responseLanguage].unavailable : socialReply(text, responseLanguage) ?? replies[responseLanguage][intent];
  const next: DemoCall = { ...call, language: responseLanguage, messages: [...call.messages,
    { speaker: "Caller", language, text, intent }, aiMessage(responseLanguage, reply),
  ] };
  if (intent === "booking") return { ...next, bookingRequested: true };
  if (intent === "staff") return requestTransfer(next, now);
  if (intent === "callback") return requestCallback(next, now);
  return next;
}


// Only fixed labels and numeric counts are eligible for browser storage.
export interface ReceptionSummary {
  topics: DemoIntent[];
  languages: Language[];
  callerTurns: number;
}
export const topicLabels: Record<DemoIntent, string> = {
  hours: "Opening hours", booking: "Appointment booking", staff: "Staff assistance", callback: "Callback", unknown: "Other enquiry",
};
export function summarizeReception(call: DemoCall): ReceptionSummary {
  if (call.restoredSummary) return call.restoredSummary;
  const caller = call.messages.filter(message => message.speaker === "Caller");
  const topics = new Set(caller.map(message => message.intent ?? classifyReceptionInput(message.text, message.language)));
  if (call.bookingRequested || call.bookingId) topics.add("booking");
  if (call.transferRequested) topics.add("staff");
  if (call.status === "callback") topics.add("callback");
  return { topics: [...topics], languages: [...new Set(caller.map(message => message.language))], callerTurns: caller.length };
}

export const HISTORY_KEY = "sevanya-demo-call-history-v1";
export const HISTORY_LIMIT = 50;
export function encodeReceptionHistory(calls: DemoCall[]): string {
  // Explicit allowlist: never persist raw transcripts, audio, or free-form caller text.
  return JSON.stringify(calls.filter(call => terminal(call.status)).slice(0, HISTORY_LIMIT).map(call => ({
    id: call.id, started: call.started, ended: call.ended ?? call.started, status: call.status,
    language: call.language, scenario: call.scenario, aiHandled: call.aiHandled,
    humanHandled: call.humanHandled, transferRequested: call.transferRequested,
    summary: summarizeReception(call),
  })));
}
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isLanguage = (x: unknown): x is Language => x === "English" || x === "Telugu" || x === "Hindi";
const isTopic = (x: unknown): x is DemoIntent => x === "hours" || x === "booking" || x === "staff" || x === "callback" || x === "unknown";
export function decodeReceptionHistory(raw: string | null): DemoCall[] {
  if (!raw) return [];
  try {
    const records: unknown = JSON.parse(raw);
    if (!Array.isArray(records)) return [];
    const result: DemoCall[] = [];
    const ids = new Set<string>();
    for (const item of records.slice(0, HISTORY_LIMIT)) {
      if (!isRecord(item)) continue;
      const { id, started, ended, status, language, scenario, aiHandled, humanHandled, transferRequested, summary } = item;
      if (typeof id !== "string" || !/^CALL-\d{3,12}$/.test(id) || ids.has(id) ||
          typeof started !== "number" || !Number.isFinite(started) ||
          typeof ended !== "number" || !Number.isFinite(ended) || ended < started ||
          (status !== "completed" && status !== "missed" && status !== "callback") ||
          !isLanguage(language) || (scenario !== "normal" && scenario !== "busy" && scenario !== "closed") ||
          typeof aiHandled !== "boolean" || typeof humanHandled !== "boolean" ||
          typeof transferRequested !== "boolean" || !isRecord(summary)) continue;
      const { topics, languages, callerTurns } = summary;
      if (!Array.isArray(topics) || !topics.every(isTopic) ||
          !Array.isArray(languages) || !languages.every(isLanguage) ||
          typeof callerTurns !== "number" || !Number.isSafeInteger(callerTurns) || callerTurns < 0) continue;
      ids.add(id);
      result.push({ id, started, ended, deadline: ended, status, language, scenario, aiHandled,
        humanHandled, transferRequested, settings: { ...defaultReceptionSettings }, messages: [],
        restoredSummary: { topics: [...new Set(topics)] as DemoIntent[], languages: [...new Set(languages)] as Language[], callerTurns } });
    }
    return result;
  } catch {
    return [];
  }
}
export function nextReceptionCallId(calls: DemoCall[]): string {
  const max = calls.reduce((value, call) => Math.max(value, Number(call.id.split("-")[1]) || 0), 0);
  return `CALL-${String(max + 1).padStart(3, "0")}`;
}


export function recordDemoBooking(call: DemoCall, appointmentId: string, date: string, time: string): DemoCall {
  if (call.status !== "ai" || !call.bookingRequested || call.bookingId) return call;
  const text = {
    English: `Your fictional appointment ${appointmentId} is scheduled for ${date} at ${time}. It is visible in the demo appointments workspace.`,
    Telugu: `మీ డెమో అపాయింట్‌మెంట్ ${appointmentId}, ${date} తేదీన ${time} సమయానికి నమోదు చేయబడింది.`,
    Hindi: `आपका डेमो अपॉइंटमेंट ${appointmentId}, ${date} को ${time} बजे दर्ज हो गया है।`,
  }[call.language];
  return { ...call, bookingId: appointmentId, messages: [...call.messages, aiMessage(call.language, text)] };
}
