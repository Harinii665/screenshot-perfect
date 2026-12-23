import { expect, it } from "vitest";
import {
  classifyReceptionInput,
  submitReceptionInput,
  defaultReceptionSettings,
  startCall,
  answerCall,
} from "@/lib/receptionist";

it.each([
  ["Can you call me back please?", "callback"],
  ["Naaku call back cheyandi", "callback"],
  ["मुझे कॉल बैक करें", "callback"],
  ["Clinic timings enti?", "hours"],
  ["Clinic timings kya hai?", "hours"],
  ["What time do you close?", "hours"],
  ["Can I speak to a person?", "staff"],
  ["Receptionist se baat karni hai", "staff"],
  ["స్టాఫ్ తో మాట్లాడాలి", "staff"],
])("understands %s locally", (text, expected) => {
  expect(classifyReceptionInput(text, "English")).toBe(expected);
});
it.each([
  "I don't want an appointment",
  "cancel my appointment",
  "appointment vaddu",
  "appointment nahi chahiye",
  "transfer me or call back",
])("ignores conflicting model actions for %s", (text) => {
  const call = startCall("test", defaultReceptionSettings, "busy", 0);
  for (const action of ["booking", "callback", "staff"] as const) {
    const result = submitReceptionInput(call, text, "English", 1, action);
    expect(result.status).toBe("ai");
    expect(result.bookingRequested).toBeFalsy();
  }
});
it("stops responding when staff accepts a mixed-language transfer", () => {
  const call = startCall("test", defaultReceptionSettings, "busy", 0);
  const handed = answerCall(submitReceptionInput(call, "staff tho matladali", "Telugu", 1), 2);
  expect(handed.status).toBe("human");
  expect(submitReceptionInput(handed, "Can I see a doctor tomorrow morning?", "English", 3)).toBe(
    handed,
  );
});

import { stopDraft, socialReply } from "@/lib/reception-phrases";
it.each([
  "హలో, రేపు డాక్టర్ అవైలబుల్గా ఉన్నారా?",
  "कल मॉर्निंग डॉक्टर अवेलेबल है क्या?",
  "Repu morning doctor available unnara?",
  "Kal morning doctor available hai kya?",
  "Is the doctor available tomorrow?",
  "Naaku appointment book cheyyali.",
])("routes availability into booking: %s", (text) =>
  expect(classifyReceptionInput(text, "English")).toBe("booking"),
);
it.each([
  "मुझे रिसेप्शन से बात करनी है।",
  "I want to talk to human.",
  "I want to talk to staff.",
  "స్టాఫ్‌తో మాట్లాడాలి",
  "Staff se baat karni hai.",
])("recognises handover %s", (text) =>
  expect(classifyReceptionInput(text, "English")).toBe("staff"),
);
it.each([
  "I don't want to make an appointment.",
  "I don't want to book an appointment.",
  "Mujhe appointment cancel karna hai.",
  "నాకు అపాయింట్మెంట్ వద్దు",
])("can stop a draft %s", (text) => expect(stopDraft(text)).toBe(true));
it("greets in Hindi", () => expect(socialReply("नमस्ते।", "Hindi")).toContain("नमस्ते"));
