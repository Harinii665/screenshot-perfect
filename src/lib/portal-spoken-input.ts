import { z } from "zod";
import { normalizePatientPhone } from "./portal-registration";

export function digits(text: string) {
  return text.replace(/[०-९౦-౯]/gu, (c) =>
    String(c.charCodeAt(0) - (c >= "౦" && c <= "౯" ? 0x0c66 : 0x0966)),
  );
}

const digitWords = [
  ["zero", "oh", "o", "nought", "शून्य", "जीरो", "ज़ीरो", "सिफर", "సున్నా", "జీరో"],
  ["one", "एक", "ఒకటి"],
  ["two", "दो", "రెండు"],
  ["three", "तीन", "మూడు"],
  ["four", "चार", "నాలుగు"],
  ["five", "पांच", "पाँच", "ఐదు"],
  ["six", "छह", "छः", "ఆరు"],
  ["seven", "सात", "ఏడు"],
  ["eight", "आठ", "ఎనిమిది"],
  ["nine", "नौ", "తొమ్మిది"],
];
// Transcribed English digit names are often written in the caller's script.
const digitAliases = [
  ["జీరో", "ज़ीरो"],
  ["వన్", "वन"],
  ["టూ", "టు", "टू"],
  ["త్రీ", "थ्री"],
  ["ఫోర్", "फोर"],
  ["ఫైవ్", "फाइव"],
  ["సిక్స్", "सिक्स"],
  ["సెవెన్", "सेवन"],
  ["ఎయిట్", "एट"],
  ["నైన్", "नाइन"],
];
digitAliases.forEach((forms, i) => digitWords[i]!.push(...forms));
const wordIndex = new Map(
  digitWords.flatMap((words, i) => words.map((w) => [w.normalize("NFKC"), String(i)] as const)),
);

export function parseSpokenPhone(text: string) {
  const clean = digits(text.normalize("NFKC"))
    .replace(/[\u200c\u200d]/gu, "")
    .toLowerCase()
    .trim()
    .replace(
      /^(?:(?:my |the )?(?:registered )?(?:phone|mobile|contact) number(?: is)?|मेरा (?:फोन|मोबाइल) नंबर(?: है)?|నా (?:ఫోన్|మొబైల్) నంబర్)\s*[:,-]?\s*/u,
      "",
    )
    .replace(/[.!?।]+$/u, "")
    .trim();
  const direct = normalizePatientPhone(clean);
  if (direct) return direct;
  const tokens = clean
    .replace(/^[+]/u, "plus ")
    .replace(/[(),.\s–—-]+/gu, " ")
    .trim()
    .split(" ");
  let result = "";
  let repeat = 1;
  for (const token of tokens) {
    if (["plus", "प्लस", "ప్లస్"].includes(token) && !result && repeat === 1) {
      result = "+";
      continue;
    }
    if (["double", "डबल", "డబుల్", "triple", "ट्रिपल", "ట్రిపుల్"].includes(token)) {
      if (repeat !== 1) return "";
      repeat = ["triple", "ट्रिपल", "ట్రిపుల్"].includes(token) ? 3 : 2;
      continue;
    }
    const value = /^\d+$/u.test(token) ? token : wordIndex.get(token);
    if (!value || (repeat !== 1 && value.length !== 1)) return "";
    result += value.repeat(repeat);
    repeat = 1;
  }
  if (repeat !== 1) return "";
  // Explicit international dial prefix, or the two unambiguous country-code lengths
  // supported by the fictional clinic tests. Never guess other missing country codes.
  if (/^00[1-9]\d{6,14}$/u.test(result)) result = "+" + result.slice(2);
  else if (/^(?:1\d{10}|91\d{10})$/u.test(result)) result = "+" + result;
  return normalizePatientPhone(result);
}

const months = [
  ["january", "jan", "जनवरी", "జనవరి"],
  ["february", "feb", "फरवरी", "फ़रवरी", "ఫిబ్రవరి"],
  ["march", "mar", "मार्च", "మార్చి"],
  ["april", "apr", "अप्रैल", "ఏప్రిల్"],
  ["may", "मई", "మే"],
  ["june", "jun", "जून", "జూన్"],
  ["july", "jul", "जुलाई", "జూలై"],
  ["august", "aug", "अगस्त", "ఆగస్టు", "ఆగస్ట్"],
  ["september", "sep", "sept", "सितंबर", "सितम्बर", "సెప్టెంబర్", "సెప్టెంబరు"],
  ["october", "oct", "अक्टूबर", "అక్టోబర్", "అక్టోబరు"],
  ["november", "nov", "नवंबर", "नवम्बर", "నవంబర్", "నవంబరు"],
  ["december", "dec", "दिसंबर", "दिसम्बर", "డిసెంబర్", "డిసెంబరు"],
];
const dayWords = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
  "thirteenth",
  "fourteenth",
  "fifteenth",
  "sixteenth",
  "seventeenth",
  "eighteenth",
  "nineteenth",
  "twentieth",
  "twenty first",
  "twenty second",
  "twenty third",
  "twenty fourth",
  "twenty fifth",
  "twenty sixth",
  "twenty seventh",
  "twenty eighth",
  "twenty ninth",
  "thirtieth",
  "thirty first",
];
const cardinals = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
  "twenty one",
  "twenty two",
  "twenty three",
  "twenty four",
  "twenty five",
  "twenty six",
  "twenty seven",
  "twenty eight",
  "twenty nine",
  "thirty",
  "thirty one",
];
const hindiDays = [
  "एक",
  "दो",
  "तीन",
  "चार",
  "पांच",
  "छह",
  "सात",
  "आठ",
  "नौ",
  "दस",
  "ग्यारह",
  "बारह",
  "तेरह",
  "चौदह",
  "पंद्रह",
  "सोलह",
  "सत्रह",
  "अठारह",
  "उन्नीस",
  "बीस",
  "इक्कीस",
  "बाईस",
  "तेईस",
  "चौबीस",
  "पच्चीस",
  "छब्बीस",
  "सत्ताईस",
  "अट्ठाईस",
  "उनतीस",
  "तीस",
  "इकतीस",
];
const teluguDays = [
  "ఒకటి",
  "రెండు",
  "మూడు",
  "నాలుగు",
  "ఐదు",
  "ఆరు",
  "ఏడు",
  "ఎనిమిది",
  "తొమ్మిది",
  "పది",
  "పదకొండు",
  "పన్నెండు",
  "పదమూడు",
  "పద్నాలుగు",
  "పదిహేను",
  "పదహారు",
  "పదిహేడు",
  "పద్దెనిమిది",
  "పంతొమ్మిది",
  "ఇరవై",
  "ఇరవై ఒకటి",
  "ఇరవై రెండు",
  "ఇరవై మూడు",
  "ఇరవై నాలుగు",
  "ఇరవై ఐదు",
  "ఇరవై ఆరు",
  "ఇరవై ఏడు",
  "ఇరవై ఎనిమిది",
  "ఇరవై తొమ్మిది",
  "ముప్పై",
  "ముప్పై ఒకటి",
];
function spokenDigits(value: string) {
  const tokens = value.split(" ");
  const result = tokens.map((token) => (/^\d+$/u.test(token) ? token : wordIndex.get(token)));
  return result.every(Boolean) ? result.join("") : "";
}
function dayNumber(value: string) {
  const number = spokenDigits(value);
  if (/^\d{1,2}$/u.test(number)) return Number(number);
  if (/^\d{1,2}(?:st|nd|rd|th)?$/u.test(value)) return Number.parseInt(value);
  const index = dayWords.indexOf(value);
  if (index >= 0) return index + 1;
  for (const words of [cardinals, hindiDays, teluguDays]) {
    const found = words.indexOf(value);
    if (found >= 0) return found + 1;
  }
  return 0;
}
function yearNumber(value: string) {
  const number = spokenDigits(value);
  if (/^\d{4}$/u.test(number)) return Number(number);
  if (value === "twenty hundred") return 2000;
  const shortYear = /^(nineteen|twenty) (.+)$/u.exec(value);
  if (shortYear) {
    const tens = [
      "",
      "",
      "twenty",
      "thirty",
      "forty",
      "fifty",
      "sixty",
      "seventy",
      "eighty",
      "ninety",
    ];
    const words = shortYear[2]!.split(" ");
    const ten = tens.indexOf(words[0]!);
    const unit = words.length === 2 ? dayNumber(words[1]!) : 0;
    const suffix = dayNumber(shortYear[2]!);
    const n =
      ten >= 2 && words.length <= 2 && (words.length === 1 || (unit >= 1 && unit <= 9))
        ? ten * 10 + unit
        : suffix;
    if (n >= 1 && n <= 99) return (shortYear[1] === "nineteen" ? 1900 : 2000) + n;
    if (shortYear[2] === "zero" || shortYear[2] === "oh") return 0;
  }
  const match =
    /^(two thousand|nineteen hundred|दो हजार|दो हज़ार|రెండు వేల|రెండు వేలు)(?: and)?(?: (.+))?$/u.exec(
      value,
    );
  if (!match) return 0;
  const remainder = match[2] ? dayNumber(match[2]) : 0;
  return match[2] && !remainder ? 0 : (match[1] === "nineteen hundred" ? 1900 : 2000) + remainder;
}
function iso(year: number, month: number, day: number) {
  if (year < 1900 || year > 9999) return "";
  const value =
    String(year).padStart(4, "0") +
    "-" +
    String(month).padStart(2, "0") +
    "-" +
    String(day).padStart(2, "0");
  return z.iso.date().safeParse(value).success ? value : "";
}
export function parseBookingDate(text: string) {
  const clean = digits(text.normalize("NFKC"))
    .toLowerCase()
    .trim()
    .replace(/[.!?।]+$/u, "")
    .replace(
      /^(?:my (?:date of birth|dob|birth date) is|(?:date of birth|dob|birth date) is|i was born on|मेरा जन्म|నా పుట్టిన తేదీ)\s*[:,]?\s*/u,
      "",
    )
    .trim();
  const numeric = clean.replace(/\s*[-/.]\s*|\s+/gu, "-");
  if (z.iso.date().safeParse(numeric).success) return numeric;
  const dmy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/u.exec(numeric);
  if (dmy) return iso(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  const compact = /^(\d{2})(\d{2})(\d{4})$/u.exec(clean);
  if (compact) return iso(Number(compact[3]), Number(compact[2]), Number(compact[1]));
  const words = clean
    .replace(/[-,/.]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .split(" ");
  if (words.length > 20) return "";
  const index = words.findIndex((token) => months.some((m) => m.includes(token)));
  if (index < 0) {
    // A spoken numeric D-M-Y may arrive as mixed digit groups and words.
    // Only accept a unique valid interpretation; never guess a date.
    const candidates = new Set<string>();
    for (let a = 1; a < words.length - 1; a++) {
      for (let b = a + 1; b < words.length; b++) {
        const day = dayNumber(words.slice(0, a).join(" "));
        const month = dayNumber(words.slice(a, b).join(" "));
        const year = yearNumber(words.slice(b).join(" "));
        const date = iso(year, month, day);
        if (date) candidates.add(date);
      }
    }
    return candidates.size === 1 ? [...candidates][0]! : "";
  }
  const month = months.findIndex((m) => m.includes(words[index]!)) + 1;
  const before = words.slice(0, index).join(" ").replace(/^the /u, "").replace(/ of$/u, "");
  const after = words.slice(index + 1).join(" ");
  if (!before) {
    const tokens = after.split(" ");
    const candidates = new Set<string>();
    for (let i = 1; i < tokens.length; i++) {
      const date = iso(
        yearNumber(tokens.slice(i).join(" ")),
        month,
        dayNumber(tokens.slice(0, i).join(" ")),
      );
      if (date) candidates.add(date);
    }
    return candidates.size === 1 ? [...candidates][0]! : "";
  }
  const day = dayNumber(before),
    year = yearNumber(after);
  return day > 0 && year >= 1900 ? iso(year, month, day) : "";
}
