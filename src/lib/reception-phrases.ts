import type { DemoIntent, Language } from "./receptionist";

// Whole utterances only. Dates and periods are interpreted separately by the clinic calendar.
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\u200c\u200d]/gu, "")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const polite = (s: string) =>
  normalize(s)
    .replace(/^(?:hello|hi|namaste|హలో|हेलो|नमस्ते|నమస్కారం) /u, "")
    .replace(/^(?:please|कृपया|దయచేసి) /u, "")
    .replace(/ (?:please|ji|जी|అండి)$/u, "");
export const dayTerms = {
  today: ["today", "aaj", "ivala", "ఈరోజు", "ఈ రోజు", "आज"],
  tomorrow: ["tomorrow", "kal", "repu", "రేపు", "कल"],
};
export const periodTerms = {
  morning: ["morning", "ఉదయం", "మార్నింగ్", "मॉर्निंग", "పొద్దున", "udayam", "subah", "सुबह"],
  afternoon: ["afternoon", "మధ్యాహ్నం", "ఆఫ్టర్నూన్", "आफ्टरनून", "madhyanam", "dopahar", "दोपहर"],
  evening: ["evening", "సాయంత్రం", "sayantram", "shaam", "शाम"],
} satisfies Record<string, string[]>;
const days = Object.values(dayTerms).flat();
const periods = Object.values(periodTerms).flat();
const time = new RegExp(
  "^(?:(" + days.join("|") + ")(?: (" + periods.join("|") + "))?|(" + periods.join("|") + "))$",
  "u",
);
export function requestedTime(text: string) {
  const clean = polite(text)
    .replace(
      /^(?:actually|make it|how about|change (?:it|the time) to|can we do|instead make it) /u,
      "",
    )
    .replace(/ instead$/u, "");
  return time.test(clean) ? clean : undefined;
}

function withoutTime(s: string) {
  const words = s.split(" ");
  // Accept a single time expression at either edge, never discard arbitrary words.
  for (const n of [3, 2, 1]) {
    if (words.length <= n) continue;
    if (time.test(words.slice(0, n).join(" "))) return words.slice(n).join(" ");
    if (
      n < words.length - 1 &&
      ["mujhe", "naaku", "naku", "मुझे", "నాకు"].includes(words[0] ?? "") &&
      time.test(words.slice(1, n + 1).join(" "))
    )
      return words.slice(n + 1).join(" ");
    if (time.test(words.slice(-n).join(" ")))
      return words.slice(0, -n).join(" ").replace(/ for$/u, "");
  }
  return s;
}
const requests: Record<Exclude<DemoIntent, "unknown">, readonly RegExp[]> = {
  booking: [
    /^(?:(?:is |are )?(?:a |the )?doctors? available(?: hai kya| unnara| unara)?|डॉक्टर (?:अवेलेबल|available|उपलब्ध)(?: है| हैं)?(?: क्या)?|డాక్టర్ (?:అవైలబుల్ ?గా|అవైలబుల్|available|అందుబాటులో) ఉన్నారా)$/u,
    /^(?:నాకు )?(?:అపాయింట్మెంట్|appointment) (?:బుక్|book) చేయాలి$/u,
    /^(?:मुझे )?(?:अपॉइंटमेंट|appointment) (?:बुक|book) करना है$/u,
    /^(?:can i|could i|may i|i want to|i would like to|i d like to) (?:see (?:a|the) doctor|(?:get|make|book|schedule|have) (?:a |an )?(?:doctor s |doctor |new )?(?:appointment|consultation|visit))$/u,
    /^(?:(?:could|can) you )?(?:book|schedule|arrange)(?: me)? (?:an? )?(?:appointment|consultation|visit)(?: for me)?$/u,
    /^(?:i need|i want|i d like) (?:an? )?(?:appointment|consultation)$/u,
    /^(?:kya )?(?:mujhe )?(?:doctor (?:ka |se )?)?appointment (?:milega|milegi|mil sakta hai|mil sakti hai|chahiye|book karna hai|book kar do)$/u,
    /^(?:क्या )?(?:मुझे )?(?:डॉक्टर (?:का |से )?)?(?:appointment|अपॉइंटमेंट|अप्वॉइंटमेंट|अपॉइंटमेन्ट) (?:मिलेगा|मिलेगी|मिल सकता है|मिल सकती है|चाहिए|बुक करना है|बुक कर दो)$/u,
    /^(?:naaku |naku )?(?:doctor )?appointment (?:unda|undaa|kavali|kaavali|book cheyyali|book cheyali|book cheyandi|dorukutunda)$/u,
    /^(?:నాకు )?(?:డాక్టర్ )?(?:appointment|అపాయింట్మెంట్) (?:ఉందా|కావాలి|బుక్ చేయండి|దొరుకుతుందా)$/u,
  ],
  hours: [
    /^(?:what (?:are|time are) (?:your|the clinic) (?:hours|timings)|what time do you (?:open|close)|when do you (?:open|close)|when does the clinic close|what time does the clinic (?:open|close))$/u,
    /^(?:clinic|hospital|क्लिनिक|हॉस्पिटल|క్లినిక్|హాస్పిటల్) (?:timings (?:kya hai|enti|क्या है|ఏంటి)|kab khulta hai|eppudu terustaru|कब बंद होता है|ఎప్పుడు మూస్తారు)$/u,
  ],
  staff: [
    /^(?:मुझे )?(?:रिसेप्शन|रिसेपशन|रिसेप्सन|स्टाफ|रिसेप्शनिस्ट) से बात (?:करना|करनी) है$/u,
    /^(?:i (?:want|need) to (?:speak|talk) to (?:a |the )?(?:human|person|receptionist|staff)|(?:मुझे )?(?:रिसेप्शन|रिसेप्शनिस्ट|स्टाफ|staff) से बात करनी है|(?:నాకు )?(?:రిసెప్షనిస్ట్|స్టాఫ్|రిసెప్షన్|staff) ?తో మాట్లాడాలి|(?:mujhe )?(?:staff|receptionist) se baat karni hai)$/u,
    /^(?:(?:can|could|may) i (?:speak|talk) to (?:a |the )?(?:human|person|receptionist|staff)|connect me (?:to|with) (?:the |a )?(?:receptionist|human|staff)|receptionist se baat karni hai|staff se baat karni hai|staff tho matladali|receptionist tho matladali|स्टाफ से बात करनी है|రిసెప్షనిస్ట్ తో మాట్లాడాలి|స్టాఫ్ తో మాట్లాడాలి)$/u,
  ],
  callback: [
    /^(?:(?:can|could|will) you call me back|i d like a callback|mujhe call back karo|mujhe wapas call karein|call back cheyandi|naaku call back cheyandi|मुझे कॉल बैक करें|కాల్ బ్యాక్ చేయండి)$/u,
  ],
};
export function naturalRequest(text: string): DemoIntent {
  const clean = polite(text);
  for (const key of ["hours", "staff", "callback", "booking"] as const) {
    const phrase = key === "booking" ? withoutTime(clean) : clean;
    if (requests[key].some((pattern) => pattern.test(phrase))) return key;
  }
  return "unknown";
}

export function socialReply(text: string, lang: Language) {
  const s = normalize(text);
  if (["hi", "hello", "namaste", "namaskaram", "नमस्ते", "నమస్కారం", "హలో", "हेलो"].includes(s))
    return {
      English: "Hello! Would you like clinic hours, a new appointment, or help from staff?",
      Hindi:
        "नमस्ते! क्लिनिक की टाइमिंग्स जाननी हैं, नया अपॉइंटमेंट लेना है या स्टाफ से बात करनी है?",
      Telugu:
        "హలో! క్లినిక్ టైమింగ్స్ తెలుసుకోవాలా, అపాయింట్‌మెంట్ కావాలా లేదా స్టాఫ్‌తో మాట్లాడాలా?",
    }[lang];
  if (["thanks", "thank you", "dhanyavad", "धन्यवाद", "ధన్యవాదాలు"].includes(s))
    return {
      English: "You're welcome. Is there anything else I can help with?",
      Hindi: "आपका स्वागत है। और कोई मदद चाहिए?",
      Telugu: "సంతోషం. ఇంకేమైనా సహాయం కావాలా?",
    }[lang];
  return undefined;
}

// Never promote a rejected or ambiguous request to an action via a model guess.
export function skipReceptionModel(text: string) {
  const s = normalize(text);
  return (
    !s ||
    !!socialReply(text, "English") ||
    /(?:^| )(?:no|not|never|don t|dont|do not|cancel|cancelled|cancellation|reschedule|change|or|and|nahi|nahin|mat|ya|aur|radd|नहीं|नही|मत|या|और|रद्द|बदलना|vaddu|vaddhu|ledu|kaadu|వద్దు|లేదు|కాదు|మరియు|లేదా|రద్దు)(?: |$)/u.test(
      s,
    )
  );
}

// Applies only to an unfinished request. This never cancels a saved visit.
export function stopDraft(text: string) {
  return /^(?:(?:i )?(?:don't|don t|dont|do not) want (?:to (?:make|book) )?(?:an? |this )?appointment|(?:stop|cancel|forget)(?: (?:this |the |my )?(?:appointment|booking))?|never mind|mujhe appointment (?:cancel karna hai|nahi chahiye)|(?:मुझे )?(?:अपॉइंटमेंट|बुकिंग|appointment) (?:नहीं (?:चाहिए|करना है)|कैंसल (?:करें|करना है)|रद्द करें)|(?:నాకు )?(?:అపాయింట్మెంట్|బుకింగ్|appointment) (?:వద్దు|క్యాన్సిల్ చేయండి)|(?:naaku )?(?:appointment|booking) vaddu)$/u.test(
    polite(text),
  );
}
