import { describe, expect, it } from "vitest";
import { answerCall, defaultReceptionSettings as settings, requestCallback, requestTransfer, sampleConversation, submitReceptionInput, startCall, endCall, summarizeReception, encodeReceptionHistory, decodeReceptionHistory, nextReceptionCallId, tickCall, defaultClinicProfile, validClinicProfile, clinicIsOpen, greetingFor, hoursReply, classifyReceptionInput, inputLanguage } from "../lib/receptionist";

describe("Receptionist routing", () => {
  it("adds one greeting after takeover, never before it", () => {
    const c = startCall("1", settings, "normal", 0);
    expect(c.messages).toHaveLength(0);
    const answered = tickCall(c, 25000);
    expect(answered.messages).toHaveLength(1);
    expect(answered.messages[0]?.speaker).toBe("AI");
    expect(tickCall(answered, 60000).messages).toHaveLength(1);
    expect(startCall("2", settings, "busy", 0).messages).toHaveLength(1);
  });
  it("adds a single return message in the last response language after unanswered transfer", () => {
    const c = sampleConversation(startCall("1", settings, "busy", 0), "Telugu");
    const transfer = requestTransfer(c, 1000);
    const returned = tickCall(transfer, 26000);
    expect(returned.messages).toHaveLength(c.messages.length + 1);
    expect(returned.messages.at(-1)?.language).toBe("Telugu");
    expect(tickCall(returned, 60000).messages).toHaveLength(returned.messages.length);
  });
  it("waits for staff, then switches precisely on configured timeout", () => {
    const c = startCall("1", settings, "normal", 0);
    expect(tickCall(c, 24999).status).toBe("ringing");
    expect(tickCall(c, 25000).status).toBe("ai");
    expect(tickCall(startCall("2", {...settings, timeout:30}, "normal", 0), 29999).status).toBe("ringing");
  });
  it("never takes over after staff answer", () => {
    const c = answerCall(startCall("1", settings, "normal", 0), 1000);
    expect(tickCall(c, 30000).status).toBe("human");
    expect(c.aiHandled).toBe(false);
  });
  it("respects human-only mode", () => {
    expect(tickCall(startCall("1", {...settings, mode:"human"}, "closed", 0), 25000).status).toBe("missed");
  });
  it("handles overflow and closed clinic", () => {
    expect(startCall("1", settings, "busy", 0).status).toBe("ai");
    expect(startCall("1", settings, "closed", 0).status).toBe("ai");
    expect(startCall("1", {...settings, overflow:false}, "busy", 0).status).toBe("ringing");
  });
  it("returns to AI if warm transfer times out and accepts a callback", () => {
    const c = requestTransfer(startCall("1", settings, "busy", 0), 1000);
    expect(answerCall(c, 2000).status).toBe("human");
    expect(requestCallback(tickCall(c, 26000), 26001).status).toBe("callback");
  });
  it("switches sample response language and respects disabled switching", () => {
    const c = startCall("1", settings, "busy", 0);
    expect(sampleConversation(sampleConversation(c, "Telugu"), "Hindi").language).toBe("Hindi");
    expect(sampleConversation({...c, settings:{...settings, languageSwitch:false}}, "Telugu").language).toBe("English");
  });
});


describe("Receptionist input", () => {
  const call = () => startCall("1", settings, "busy", 0);
  it("answers supported English hours without changing routing", () => {
    const result = submitReceptionInput(call(), "What are the clinic opening hours?", "English", 1000);
    expect(result.status).toBe("ai");
    expect(result.messages.at(-1)?.text).toContain("9 am");
  });
  it("recognises Telugu and Hindi text scripts and switches response language", () => {
    const telugu = submitReceptionInput(call(), "క్లినిక్ ఎప్పుడు తెరిచి ఉంటుంది?", "English", 1000);
    expect(telugu.language).toBe("Telugu");
    const hindi = submitReceptionInput(telugu, "क्लिनिक कब खुलता है?", "Telugu", 2000);
    expect(hindi.language).toBe("Hindi");
  });
  it("requests staff for an explicit supported phrase", () => {
    const result = submitReceptionInput(call(), "I want to speak to a human", "English", 1000);
    expect(result.status).toBe("transfer");
    expect(result.deadline).toBe(26000);
    expect(result.messages.at(-2)?.speaker).toBe("Caller");
  });
  it("does not transfer for negated or unrecognised phrases", () => {
    expect(submitReceptionInput(call(), "Do not request staff", "English", 1000).status).toBe("ai");
  });
  it("honours disabled transfer, callback and language switching", () => {
    const disabled = {...call(), settings: {...settings, handover: false, callback: false, languageSwitch: false}};
    expect(submitReceptionInput(disabled, "मुझे स्टाफ से बात करनी है", "Hindi", 1000).language).toBe("English");
    expect(submitReceptionInput(disabled, "request staff", "English", 1000).status).toBe("ai");
    expect(submitReceptionInput(disabled, "call me back", "English", 1000).status).toBe("ai");
  });
  it("records an explicit demo callback but never edits a completed call", () => {
    const result = submitReceptionInput(call(), "Please call me back", "English", 1000);
    expect(result.status).toBe("callback");
    expect(submitReceptionInput(result, "opening hours", "English", 2000)).toBe(result);
  });
  it("uses a bounded fallback for unknown questions and ignores empty input", () => {
    const current = call();
    expect(submitReceptionInput(current, "   ", "English", 1000)).toBe(current);
    const result = submitReceptionInput(current, "x".repeat(500), "English", 1000);
    expect(result.messages.at(-2)?.text).toHaveLength(300);
    expect(result.messages.at(-1)?.text).toContain("only demonstrate");
  });
});

describe("Receptionist handover and history", () => {
  const call = () => startCall("CALL-001", settings, "busy", 0);
  it("summarizes classified enquiries and direct transfer requests", () => {
    const asked = sampleConversation(call(), "Telugu");
    const transferred = requestTransfer(asked, 1000);
    expect(summarizeReception(transferred)).toEqual({topics: ["hours", "staff"], languages: ["Telugu"], callerTurns: 1});
  });
  it("persists only finished metadata and fixed topics, never raw text", () => {
    const asked = submitReceptionInput(call(), "fictional private text", "English", 1000);
    const finished = endCall(asked, 2000);
    const active = startCall("CALL-002", settings, "normal", 3000);
    const encoded = encodeReceptionHistory([active, finished]);
    expect(encoded).not.toContain("fictional private text");
    expect(encoded).not.toContain("messages");
    const restored = decodeReceptionHistory(encoded);
    expect(restored).toHaveLength(1);
    expect(restored[0]?.status).toBe("completed");
    expect(restored[0]?.messages).toEqual([]);
    expect(restored[0] && summarizeReception(restored[0])).toEqual({topics:["unknown"],languages:["English"],callerTurns:1});
    expect(nextReceptionCallId(restored)).toBe("CALL-002");
  });
  it("rejects malformed or nonterminal storage records", () => {
    expect(decodeReceptionHistory("{")).toEqual([]);
    expect(decodeReceptionHistory('[{"id":"CALL-001","status":"ringing"}]')).toEqual([]);
    const valid = JSON.parse(encodeReceptionHistory([endCall(call(), 1000)]));
    valid[0].summary.topics.push("raw caller text");
    expect(decodeReceptionHistory(JSON.stringify(valid))).toEqual([]);
  });
  it("caps retained history and prevents duplicate restored ids", () => {
    const calls = Array.from({length: 60}, (_, i) => endCall(startCall(`CALL-${String(i+1).padStart(3, "0")}`, settings, "busy", 0), 1000));
    expect(decodeReceptionHistory(encodeReceptionHistory(calls))).toHaveLength(50);
    const item = endCall(call(), 1000);
    expect(decodeReceptionHistory(encodeReceptionHistory([item,item]))).toHaveLength(1);
  });
});

describe("Clinic-specific receptionist configuration", () => {
  it("validates a same-day schedule and at least one working day and language", () => {
    expect(validClinicProfile(defaultClinicProfile)).toBe(true);
    expect(validClinicProfile({...defaultClinicProfile, opens:"18:00", closes:"08:00"})).toBe(false);
    expect(validClinicProfile({...defaultClinicProfile, days:[]})).toBe(false);
    expect(validClinicProfile({...defaultClinicProfile, languages:["Hindi"]})).toBe(false);
  });
  it("detects local open hours including the closing-time boundary", () => {
    expect(clinicIsOpen(defaultClinicProfile, new Date(2026, 11, 14, 9, 0))).toBe(true);
    expect(clinicIsOpen(defaultClinicProfile, new Date(2026, 11, 14, 17, 0))).toBe(false);
    expect(clinicIsOpen(defaultClinicProfile, new Date(2026, 11, 13, 10, 0))).toBe(false);
  });
  it("uses custom greeting placeholders and configured hours", () => {
    const profile = {...defaultClinicProfile, name:"Lotus Demo Clinic", opens:"10:30", closes:"18:00", days:[1,3], greetings:{...defaultClinicProfile.greetings, English:"Welcome to {clinic}, your demo reception."}};
    expect(greetingFor(profile,"English")).toContain("Welcome to Lotus Demo Clinic");
    expect(hoursReply(profile,"English")).toContain("10:30 am to 6 pm on Monday, Wednesday");
    expect(hoursReply(profile,"Telugu")).toContain("10:30");
    const call = startCall("1", {...settings,profile}, "busy", 0);
    expect(call.messages[0]?.text).toContain("Lotus Demo Clinic");
    expect(submitReceptionInput(call,"opening hours","English",1000).messages.at(-1)?.text).toContain("10:30 am");
  });
  it("defaults to the configured language and prevents disabled language actions", () => {
    const profile = {...defaultClinicProfile, defaultLanguage:"Telugu" as const, languages:["Telugu" as const]};
    const call = tickCall(startCall("1",{...settings, profile},"normal",0),25000);
    expect(call.language).toBe("Telugu");
    expect(call.messages[0]?.language).toBe("Telugu");
    expect(sampleConversation(call,"Hindi")).toBe(call);
    expect(submitReceptionInput(call,"request staff","English",26000).status).toBe("ai");
  });
  it("snapshots clinic configuration for a call already in progress", () => {
    const profile = {...defaultClinicProfile, name:"First demo clinic", days:[...defaultClinicProfile.days], greetings:{...defaultClinicProfile.greetings}};
    const call = startCall("1",{...settings, profile},"normal",0);
    profile.name = "Second demo clinic";
    profile.days.push(0);
    profile.greetings.English = "Changed";
    expect(tickCall(call,25000).messages[0]?.text).toContain("First demo clinic");
    expect(call.settings.profile.days).not.toContain(0);
  });
});


describe("Multilingual hours and quick replies", () => {
  it("speaks the configured hospital name in every language", () => {
    expect(hoursReply(defaultClinicProfile, "Telugu")).toContain("నార్త్‌ఫీల్డ్ ఆసుపత్రి");
    expect(hoursReply(defaultClinicProfile, "Hindi")).toContain("नॉर्थफील्ड अस्पताल");
    expect(hoursReply(defaultClinicProfile, "English")).toContain("Northfield Hospital");
    expect(hoursReply({...defaultClinicProfile, name:"Lotus Clinic"}, "Telugu")).toContain("Lotus Clinic");
    expect(hoursReply({...defaultClinicProfile, name:"Lotus Clinic"}, "Hindi")).toContain("Lotus Clinic");
  });
  it("groups consecutive days without implying service on a closed day", () => {
    expect(hoursReply(defaultClinicProfile, "Telugu")).toContain("సోమవారం నుంచి శుక్రవారం వరకు");
    expect(hoursReply({...defaultClinicProfile, days:[1,3]}, "English")).toContain("Monday, Wednesday");
    expect(hoursReply(defaultClinicProfile, "Telugu")).toContain("సాయంత్రం 5 గంటల");
  });
  it("handles common hospital hours questions immediately in three languages", () => {
    expect(classifyReceptionInput("What are the hospital timings?", "English")).toBe("hours");
    expect(classifyReceptionInput("హాస్పిటల్ టైమింగ్స్ ఏంటి?", "Telugu")).toBe("hours");
    expect(classifyReceptionInput("మీ క్లినిక్ యొక్క సమయాలు తెలుపుము.", inputLanguage("మీ క్లినిక్ యొక్క సమయాలు తెలుపుము.", "English"))).toBe("hours");
    expect(classifyReceptionInput("अस्पताल का समय क्या है?", "Hindi")).toBe("hours");
    expect(classifyReceptionInput("Do not book an appointment", "English")).toBe("unknown");
    expect(classifyReceptionInput("Can you diagnose my headache?", "English")).toBe("unknown");
  });
});

it("uses the configured name and avoids the generic Telugu hospital wording", () => {
  const greeting = greetingFor(defaultClinicProfile, "Telugu");
  expect(greeting).toContain("నార్త్‌ఫీల్డ్ ఆసుపత్రి");
  expect(greeting).not.toContain("నమూనా");
  expect(hoursReply(defaultClinicProfile, "Telugu")).not.toContain("నమూనా");
});


describe("Short multilingual speech recognition results", () => {
  it.each(["मुझे अपॉइंटमेंट", "मुझे अप्वॉइंट", "अप्वॉइंटमेंट", "mujhe appointment"])("opens a booking form for Hindi transcript %s", (phrase) => {
    const result = submitReceptionInput(startCall("1", settings, "busy", 0), phrase, "Hindi", 1000);
    expect(result.language).toBe("Hindi");
    expect(result.bookingRequested).toBe(true);
    expect(result.bookingId).toBeUndefined();
  });
  it.each(["నాకు అపాయింట్‌మెంట్", "నాకు అపాయింట్మెంట్ కావాలి", "అపాయింట్", "naaku appointment"])("opens a booking form for Telugu transcript %s", (phrase) => {
    const result = submitReceptionInput(startCall("1", settings, "busy", 0), phrase, "Telugu", 1000);
    expect(result.language).toBe("Telugu");
    expect(result.bookingRequested).toBe(true);
    expect(result.bookingId).toBeUndefined();
  });
  it.each(["హాస్పిటల్ టైమింగ్", "ఆసుపత్రి సమయాలు", "సమయం"])("answers Telugu hours for a brief transcript %s", (phrase) => {
    const result = submitReceptionInput(startCall("1", settings, "busy", 0), phrase, "Telugu", 1000);
    expect(result.language).toBe("Telugu");
    expect(result.messages.at(-1)?.text).toContain("నార్త్‌ఫీల్డ్ ఆసుపత్రి");
  });
  it("does not classify cancellation, medical or negative requests as new bookings", () => {
    for (const [phrase, language] of [["मुझे अपॉइंटमेंट नहीं चाहिए", "Hindi"], ["अपॉइंटमेंट रद्द करना है", "Hindi"], ["నాకు అపాయింట్‌మెంట్ వద్దు", "Telugu"], ["అపాయింట్‌మెంట్ రద్దు చేయండి", "Telugu"], ["appointment cancellation", "English"]] as const) {
      expect(classifyReceptionInput(phrase, language)).toBe("unknown");
    }
  });
});
