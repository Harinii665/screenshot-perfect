// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { voiceRequest } from "../lib/voice.server";
import {
  defaultReceptionSettings,
  startCall,
  submitReceptionInput,
  summarizeReception,
} from "../lib/receptionist";

const code = "test-only-credential";
const send = (body: object, token = code) =>
  voiceRequest(
    new Request("https://example.org/api/sevanya-voice", {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-code": token },
      body: JSON.stringify(body),
    }),
  );
const mock = vi.fn();
beforeEach(() => {
  vi.stubEnv("SEVANYA_DEMO_CODE", code);
  vi.stubEnv("GROQ_API_KEY", "fake");
  vi.stubEnv("SARVAM_API_KEY", "fake");
  vi.stubGlobal("fetch", mock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  mock.mockReset();
});
it("fails closed before contacting providers", async () => {
  expect((await send({ action: "check" }, "wrong")).status).toBe(403);
  vi.stubEnv("SEVANYA_DEMO_CODE", "");
  expect((await send({ action: "check" })).status).toBe(503);
  expect(mock).not.toHaveBeenCalled();
});
it("checks access without spending credits", async () => {
  expect((await send({ action: "check" })).status).toBe(200);
  expect(mock).not.toHaveBeenCalled();
});
it("uses a Telugu transcript without sending the demo password upstream", async () => {
  mock.mockResolvedValueOnce(Response.json({ transcript: "సమయం" }));
  const r = await voiceRequest(
    new Request("https://example.org/api/sevanya-voice", {
      method: "POST",
      headers: { "content-type": "audio/webm", "x-language": "te-IN", "x-demo-code": code },
      body: "clip",
    }),
  );
  expect(await r.json()).toEqual({ text: "సమయం" });
  expect(mock.mock.calls[0]?.[1].body.get("language_code")).toBe("te-IN");
  expect(JSON.stringify(mock.mock.calls)).not.toContain(code);
});
it("opens the booking form without committing an appointment", async () => {
  mock.mockResolvedValueOnce(
    Response.json({ choices: [{ message: { content: '{"intent":"booking"}' } }] }),
  );
  const text = "Can I schedule a visit?";
  const { intent } = await (await send({ action: "understand", locale: "en-IN", text })).json();
  const call = startCall("CALL-001", { ...defaultReceptionSettings, mode: "ai" }, "normal", 0);
  const next = submitReceptionInput(call, text, "English", 1, intent);
  expect(next.bookingRequested).toBe(true);
  expect(next.bookingId).toBeUndefined();
  expect(summarizeReception(next).topics).toContain("booking");
});
it("rejects unsupported model output and invalid locale", async () => {
  mock.mockResolvedValueOnce(
    Response.json({ choices: [{ message: { content: '{"intent":"prescribe"}' } }] }),
  );
  expect(
    (await send({ action: "understand", locale: "en-IN", text: "Could your team fit me in?" }))
      .status,
  ).toBe(502);
  expect((await send({ action: "speak", locale: "x", text: "hello" })).status).toBe(400);
});
it("requests Telugu audio and hides upstream errors", async () => {
  mock
    .mockResolvedValueOnce(Response.json({ audios: ["AAAA"] }))
    .mockResolvedValueOnce(new Response("secret", { status: 401 }));
  const req = { action: "speak", locale: "te-IN", text: "నమస్కారం" };
  expect(await (await send(req)).json()).toEqual({ wav: "AAAA" });
  expect(JSON.parse(mock.mock.calls[0]?.[1].body).language_code).toBe("te-IN");
  expect(await (await send(req)).json()).toEqual({});
});
it("rejects an oversized JSON request with no or false content-length before provider calls", async () => {
  const body = JSON.stringify({ action: "check", extra: "x".repeat(5100) });
  for (const length of [undefined, "10"]) {
    const headers = new Headers({ "content-type": "application/json", "x-demo-code": code });
    if (length) headers.set("content-length", length);
    const r = await voiceRequest(
      new Request("https://example.org/api/sevanya-voice", { method: "POST", headers, body }),
    );
    expect(r.status).toBe(413);
    expect(r.headers.get("cache-control")).toBe("no-store");
  }
  expect(mock).not.toHaveBeenCalled();
});
it("rejects oversized audio without a declared content-length", async () => {
  const r = await voiceRequest(
    new Request("https://example.org/api/sevanya-voice", {
      method: "POST",
      headers: { "content-type": "audio/webm", "x-language": "en-IN", "x-demo-code": code },
      body: new Uint8Array(900001),
    }),
  );
  expect(r.status).toBe(413);
  expect(mock).not.toHaveBeenCalled();
});

it.each([
  "hello",
  "मेरी appointment नहीं चाहिए",
  "appointment vaddu",
  "cancel my visit",
  "book or request staff",
  "call me on 1234567890",
  "test@example.org",
])("keeps restricted or local turns away from the model: %s", async (text) => {
  const result = await send({ action: "understand", locale: "en-IN", text });
  expect(await result.json()).toEqual({ intent: "unknown" });
  expect(mock).not.toHaveBeenCalled();
});
it("allows gated Sarvam audio without a Groq key and skips classification", async () => {
  vi.stubEnv("GROQ_API_KEY", "");
  expect((await send({ action: "check" })).status).toBe(200);
  expect((await send({ action: "check" }, "wrong")).status).toBe(403);
  expect(
    await (await send({ action: "understand", locale: "hi-IN", text: "कुछ पूछना है" })).json(),
  ).toEqual({ intent: "unknown" });
  mock.mockResolvedValueOnce(Response.json({ audios: ["AAAA"] }));
  expect(await (await send({ action: "speak", locale: "hi-IN", text: "नमस्ते" })).json()).toEqual({
    wav: "AAAA",
  });
  expect(mock).toHaveBeenCalledOnce();
  expect(mock.mock.calls[0]?.[0]).toContain("sarvam.ai");
});

it("requests language detection per audio turn", async () => {
  mock.mockResolvedValueOnce(Response.json({ transcript: "नमस्ते", language_code: "hi-IN" }));
  const r = await voiceRequest(
    new Request("https://example.org/api/sevanya-voice", {
      method: "POST",
      headers: { "content-type": "audio/webm", "x-language": "unknown", "x-demo-code": code },
      body: "clip",
    }),
  );
  expect(await r.json()).toEqual({ text: "नमस्ते", locale: "hi-IN" });
  expect(mock.mock.calls[0]?.[1].body.get("language_code")).toBe("unknown");
});
