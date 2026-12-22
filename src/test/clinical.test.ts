// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initialAppointments } from "../data/mock";
import { recordFacts, validateHighlights, saveVisitNote } from "../lib/clinical";
import { clinicalSummaryRequest } from "../lib/clinical.server";

const code = "test-only-credential";
const mock = vi.fn();
const send = (body: object, token = code) =>
  clinicalSummaryRequest(
    new Request("https://example.org/api/sevanya-clinical-summary", {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-code": token },
      body: JSON.stringify(body),
    }),
  );
beforeEach(() => {
  vi.stubEnv("SEVANYA_DEMO_CODE", code);
  vi.stubEnv("GROQ_API_KEY", "fake");
  vi.stubGlobal("fetch", mock);
});
afterEach(() => {
  mock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("uses only the selected fictional patient's record facts", () => {
  const facts = recordFacts("PT-20481");
  expect(facts[0]?.text).toBe("Penicillin");
  expect(facts.some((f) => f.id === "DX-7201")).toBe(true);
  expect(facts.some((f) => f.id === "DX-7203")).toBe(false);
  expect(recordFacts("PT-20485")).toEqual([]);
  expect(validateHighlights(facts, ["DX-7203"])).toBeNull();
  expect(validateHighlights(facts, ["history-0", "history-0"])).toBeNull();
  expect(validateHighlights(facts, ["history-0"])?.map((f) => f.id)).toEqual([
    "allergies",
    "history-0",
  ]);
  const five = facts
    .filter((f) => f.id !== "allergies")
    .slice(0, 5)
    .map((f) => f.id);
  const selected = validateHighlights(facts, five)!;
  expect(selected).toHaveLength(5);
  expect(
    validateHighlights(
      facts,
      selected.map((f) => f.id),
    ),
  ).toEqual(selected);
});

it("requires private demo access and rejects added free text or unknown patients", async () => {
  expect((await send({ patientId: "PT-20481" }, "wrong")).status).toBe(403);
  expect((await send({ patientId: "PT-20481", text: "private" })).status).toBe(400);
  expect((await send({ patientId: "PT-20485" })).status).toBe(404);
  vi.stubEnv("GROQ_API_KEY", "");
  expect((await send({ patientId: "PT-20481" })).status).toBe(503);
  expect(mock).not.toHaveBeenCalled();
});

it("selects source IDs with Groq, keeps the demo password private, rejects invented references", async () => {
  mock.mockResolvedValueOnce(
    Response.json({
      choices: [{ message: { content: '{"highlights":["DX-7201","history-0"]}' } }],
    }),
  );
  expect(await (await send({ patientId: "PT-20481" })).json()).toEqual({
    highlights: ["allergies", "DX-7201", "history-0"],
  });
  const request = JSON.parse(mock.mock.calls[0]?.[1].body);
  expect(request.messages[1].content).toContain("DX-7201");
  expect(request.messages[1].content).not.toContain("DX-7203");
  expect(request.messages[1].content).not.toContain("example.org");
  expect(JSON.stringify(mock.mock.calls)).not.toContain(code);
  mock.mockResolvedValueOnce(
    Response.json({ choices: [{ message: { content: '{"highlights":["invented diagnosis"]}' } }] }),
  );
  expect((await send({ patientId: "PT-20481" })).status).toBe(502);
});

it("allows draft notes only for active or completed visits assigned to this clinician", () => {
  expect(saveVisitNote(initialAppointments, {}, "APT-30105", "note", "summary", false)).toBeNull();
  expect(saveVisitNote(initialAppointments, {}, "APT-30110", "note", "summary", false)).toBeNull();
  expect(saveVisitNote(initialAppointments, {}, "APT-30103", "note", "summary", true)).toBeNull();
  expect(
    saveVisitNote(initialAppointments, {}, "APT-30103", "note", "", false)?.["APT-30103"]
      ?.published,
  ).toBe(false);
});

it("publishes only completed visits with separate nonempty reviewed summary and preserves finalized note", () => {
  expect(saveVisitNote(initialAppointments, {}, "APT-30090", "note", "", true)).toBeNull();
  const notes = saveVisitNote(
    initialAppointments,
    {},
    "APT-30090",
    "private note",
    "patient summary",
    true,
  )!;
  expect(notes["APT-30090"]).toEqual({
    appointmentId: "APT-30090",
    clinicianNote: "private note",
    patientSummary: "patient summary",
    published: true,
  });
  expect(
    saveVisitNote(initialAppointments, notes, "APT-30090", "changed", "changed", false),
  ).toBeNull();
});
it("bounds actual UTF-8 request bytes even if content-length is missing", async () => {
  const r = await send({ patientId: "PT-20481", extra: "అ".repeat(180) });
  expect(r.status).toBe(413);
  expect(r.headers.get("cache-control")).toBe("no-store");
  expect(mock).not.toHaveBeenCalled();
});
