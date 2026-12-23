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
