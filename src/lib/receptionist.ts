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
