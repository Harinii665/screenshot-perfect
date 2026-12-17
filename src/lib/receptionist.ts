export type RoutingMode = "hybrid" | "ai" | "human";
export type Language = "English" | "Telugu" | "Hindi";
export type Scenario = "normal" | "busy" | "closed";
export type CallStatus = "ringing" | "ai" | "human" | "transfer" | "callback" | "completed" | "missed";

export interface ReceptionSettings {
  mode: RoutingMode;
  timeout: number;
  overflow: boolean;
  afterHours: boolean;
  languageSwitch: boolean;
  handover: boolean;
  callback: boolean;
}
export const defaultReceptionSettings: ReceptionSettings = {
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
  messages: { speaker: "Caller" | "AI"; text: string; language: Language }[];
}
export const terminal = (status: CallStatus) => ["callback", "completed", "missed"].includes(status);

const greetings: Record<Language, string> = {
  English: "Hello, welcome to Northfield Hospital's demo reception. I am the virtual receptionist. How can I help you today?",
  Telugu: "నమస్కారం. నార్త్‌ఫీల్డ్ ఆసుపత్రి నమూనా రిసెప్షన్‌కు స్వాగతం. నేను వర్చువల్ రిసెప్షనిస్ట్‌ని. మీకు ఎలా సహాయం చేయగలను?",
  Hindi: "नमस्कार। नॉर्थफील्ड अस्पताल के डेमो रिसेप्शन में आपका स्वागत है। मैं वर्चुअल रिसेप्शनिस्ट हूँ। मैं आपकी कैसे मदद कर सकती हूँ?",
};
const resumeMessages: Record<Language, string> = {
  English: "Thank you for waiting. The receptionist is unavailable. I can continue helping or you can request a callback.",
  Telugu: "వేచి ఉన్నందుకు ధన్యవాదాలు. రిసెప్షనిస్ట్ ప్రస్తుతం అందుబాటులో లేరు. నేను సహాయం కొనసాగించగలను లేదా మీరు తిరిగి కాల్ చేయమని అడగవచ్చు.",
  Hindi: "प्रतीक्षा करने के लिए धन्यवाद। रिसेप्शनिस्ट अभी उपलब्ध नहीं हैं। मैं मदद जारी रख सकती हूँ या आप वापस कॉल करने का अनुरोध कर सकते हैं।",
};

function aiMessage(language: Language, text: string): DemoCall["messages"][number] {
  return { speaker: "AI", language, text };
}

export function startCall(id: string, settings: ReceptionSettings, scenario: Scenario, now: number): DemoCall {
  const ai = settings.mode !== "human" && (settings.mode === "ai" ||
    (scenario === "busy" && settings.overflow) || (scenario === "closed" && settings.afterHours));
  return {
    id, started: now, deadline: now + settings.timeout * 1000, status: ai ? "ai" : "ringing",
    language: "English", aiHandled: ai, humanHandled: false, transferRequested: false,
    scenario, settings: { ...settings }, messages: ai ? [aiMessage("English", greetings.English)] : [],
  };
}

export function tickCall(call: DemoCall, now: number): DemoCall {
  if (now < call.deadline) return call;
  if (call.status === "ringing") {
    if (call.settings.mode === "hybrid") return { ...call, status: "ai", aiHandled: true, messages: [...call.messages, aiMessage(call.language, greetings[call.language])] };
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

const demoPhrases: Record<Language, { question: string; response: string }> = {
  English: { question: "What are the clinic opening hours?", response: "This fictional clinic is open 9 am to 5 pm, Monday to Friday." },
  Telugu: { question: "క్లినిక్ ఎప్పుడు తెరిచి ఉంటుంది?", response: "ఈ నమూనా క్లినిక్ సోమవారం నుండి శుక్రవారం వరకు ఉదయం 9 నుండి సాయంత్రం 5 వరకు తెరిచి ఉంటుంది." },
  Hindi: { question: "क्लिनिक कब खुलता है?", response: "यह काल्पनिक क्लिनिक सोमवार से शुक्रवार सुबह 9 से शाम 5 बजे तक खुला रहता है।" },
};
export function sampleConversation(call: DemoCall, language: Language): DemoCall {
  if (call.status !== "ai") return call;
  const responseLanguage = call.settings.languageSwitch ? language : call.language;
  return { ...call, language: responseLanguage, messages: [...call.messages,
    { speaker: "Caller", text: demoPhrases[language].question, language },
    { speaker: "AI", text: demoPhrases[responseLanguage].response, language: responseLanguage },
  ] };
}

// Deliberately small, deterministic administrative vocabulary for a fictional demo.
type DemoIntent = "hours" | "staff" | "callback" | "unknown";
const phrases: Record<Language, Record<Exclude<DemoIntent, "unknown">, string[]>> = {
  English: {
    hours: ["what are the clinic opening hours", "what are your opening hours", "when is the clinic open", "opening hours", "clinic opening hours", "when does the clinic open"],
    staff: ["i want to speak to a human", "i want to speak to staff", "please connect me to staff", "talk to a human", "speak to a human", "speak to staff", "connect me to staff", "request staff", "transfer me to a receptionist", "can i speak to a receptionist"],
    callback: ["request callback", "please call me back", "call me back", "i want a callback"],
  },
  Telugu: {
    hours: ["క్లినిక్ ఎప్పుడు తెరిచి ఉంటుంది", "క్లినిక్ ఎప్పుడు తెరుస్తారు", "క్లినిక్ సమయాలు"],
    staff: ["సిబ్బందితో మాట్లాడాలి", "సిబ్బందితో మాట్లాడాలనుకుంటున్నాను", "రిసెప్షనిస్ట్‌తో మాట్లాడాలి"],
    callback: ["నాకు తిరిగి కాల్ చేయండి", "తిరిగి కాల్ చేయండి"],
  },
  Hindi: {
    hours: ["क्लिनिक कब खुलता है", "क्लिनिक का समय क्या है", "क्लिनिक के खुलने का समय"],
    staff: ["मुझे स्टाफ से बात करनी है", "मुझे रिसेप्शनिस्ट से बात करनी है", "कृपया स्टाफ से बात करवाइए"],
    callback: ["मुझे वापस कॉल करें", "कृपया वापस कॉल करें"],
  },
};
const normalize = (s: string) => s.normalize("NFC").toLowerCase().replace(/[\p{P}\p{S}]/gu, " ").replace(/\s+/g, " ").trim();
export function inputLanguage(text: string, selected: Language): Language {
  const telugu = /[\u0c00-\u0c7f]/u.test(text);
  const hindi = /[\u0900-\u097f]/u.test(text);
  if (telugu && !hindi) return "Telugu";
  if (hindi && !telugu) return "Hindi";
  return selected;
}
function classifyReceptionInput(text: string, language: Language): DemoIntent {
  const normalized = normalize(text);
  return (["hours", "staff", "callback"] as const)
    .find(key => phrases[language][key].some(phrase => normalize(phrase) === normalized)) ?? "unknown";
}
const replies: Record<Language, Record<"staff" | "callback" | "unavailable" | "unknown", string>> = {
  English: {
    staff: "I will request a transfer to the simulated receptionist. Please wait.",
    callback: "Your simulated callback request has been recorded for this session.",
    unavailable: "That option is disabled in this demo clinic's settings.",
    unknown: "I can only demonstrate opening hours, staff transfer and callback requests. For anything else, please contact the clinic directly.",
  },
  Telugu: {
    staff: "నమూనా రిసెప్షనిస్ట్‌కు కాల్ బదిలీ చేయడానికి ప్రయత్నిస్తాను.",
    callback: "ఈ నమూనా సెషన్‌లో తిరిగి కాల్ చేయాలనే అభ్యర్థన నమోదు చేయబడింది.",
    unavailable: "ఈ నమూనా క్లినిక్ సెట్టింగుల్లో ఆ ఎంపిక అందుబాటులో లేదు.",
    unknown: "ఈ నమూనాలో క్లినిక్ సమయాలు, సిబ్బందికి బదిలీ, తిరిగి కాల్ అభ్యర్థనలు మాత్రమే చూపగలను. ఇతర విషయాలకు క్లినిక్‌ను నేరుగా సంప్రదించండి.",
  },
  Hindi: {
    staff: "मैं डेमो रिसेप्शनिस्ट से संपर्क करने का प्रयास करूँगी। कृपया प्रतीक्षा करें।",
    callback: "इस डेमो सत्र में आपके कॉलबैक का अनुरोध दर्ज हो गया है।",
    unavailable: "डेमो क्लिनिक की सेटिंग में यह विकल्प बंद है।",
    unknown: "इस डेमो में मैं केवल खुलने का समय, स्टाफ से संपर्क और कॉलबैक दिखा सकती हूँ। अन्य बातों के लिए सीधे क्लिनिक से संपर्क करें।",
  },
};

export function submitReceptionInput(call: DemoCall, raw: string, selected: Language, now: number): DemoCall {
  const text = raw.trim().slice(0, 300);
  if (call.status !== "ai" || !text) return call;
  const language = inputLanguage(text, selected);
  const responseLanguage = call.settings.languageSwitch ? language : call.language;
  const intent = classifyReceptionInput(text, language);
  const reply = intent === "hours" ? demoPhrases[responseLanguage].response :
    (intent === "staff" && !call.settings.handover) || (intent === "callback" && !call.settings.callback)
      ? replies[responseLanguage].unavailable : replies[responseLanguage][intent];
  const next: DemoCall = { ...call, language: responseLanguage, messages: [...call.messages,
    { speaker: "Caller", language, text }, aiMessage(responseLanguage, reply),
  ] };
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
  hours: "Opening hours", staff: "Staff assistance", callback: "Callback", unknown: "Other enquiry",
};
export function summarizeReception(call: DemoCall): ReceptionSummary {
  if (call.restoredSummary) return call.restoredSummary;
  const caller = call.messages.filter(message => message.speaker === "Caller");
  const topics = new Set(caller.map(message => classifyReceptionInput(message.text, message.language)));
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
const isTopic = (x: unknown): x is DemoIntent => x === "hours" || x === "staff" || x === "callback" || x === "unknown";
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
