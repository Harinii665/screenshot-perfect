import { describe, expect, it } from "vitest";
import { answerCall, defaultReceptionSettings as settings, requestCallback, requestTransfer, sampleConversation, startCall, tickCall } from "../lib/receptionist";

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
