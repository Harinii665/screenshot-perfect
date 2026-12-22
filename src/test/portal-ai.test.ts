import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { PortalData, PortalWorkspace } from "@/lib/portal-types";
import { authorizedPortalRole } from "@/lib/portal-access.server";
import { loadClinicalNote } from "@/lib/portal-documentation.server";
import {
  organizePortalClinicalNote,
  selectPortalPreVisitHighlights,
  classifyPortalReception,
  groqJson,
} from "@/lib/portal-ai.server";
import { organizeClinicalSource, hasContactLikeText } from "@/lib/portal-ai";
vi.mock("@/lib/portal-access.server", () => ({ authorizedPortalRole: vi.fn() }));
vi.mock("@/lib/portal-documentation.server", () => ({ loadClinicalNote: vi.fn() }));
const organizationId = "00000000-0000-4000-8000-000000000001";
const appointmentId = "00000000-0000-4000-8000-000000000002";
const patientId = "00000000-0000-4000-8000-000000000003";
const userId = "00000000-0000-4000-8000-000000000004";
const db = {} as SupabaseClient<Database>;
const clinical = {
  organizationId,
  appointmentId,
  source: "Fictional history statement\nFictional observed statement",
  fictionalOnly: true,
};
const reception = {
  organizationId,
  text: "Could you arrange a fresh visit for me please?",
  language: "English",
  fictionalOnly: true,
};
const grouping = {
  items: [
    { index: 0, section: "Reported history" },
    { index: 1, section: "Recorded observations" },
  ],
};
const workspace = {
  role: "doctor",
  organization: { id: organizationId, isFictional: true, name: "Secret Hospital" },
  patients: [
    { id: patientId, registration: "Complete", name: "Hidden Patient", recordNumber: "PRIVATE-ID" },
  ],
  appointments: [
    {
      id: appointmentId,
      patientId,
      practitionerId: "doctor",
      status: "completed",
      type: "Custom private label",
      startsAt: "2026-12-21T04:00:00Z",
      patientName: "Hidden Patient",
    },
    { id: "other", patientId, practitionerId: "another-doctor", status: "completed" },
  ],
  ownPractitionerIds: ["doctor"],
  clinic: null,
} as PortalWorkspace;
const read = vi.fn(async () => ({ workspace }) as PortalData);
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authorizedPortalRole).mockResolvedValue("doctor");
  vi.mocked(loadClinicalNote).mockResolvedValue({ ok: true, note: null });
  read.mockResolvedValue({ workspace } as PortalData);
});
it("reconstructs each original note line, never model-generated clinical text", async () => {
  const ai = vi.fn(async () => grouping);
  const r = await organizePortalClinicalNote(db, userId, clinical, ai);
  expect(r).toEqual({
    ok: true,
    suggestion:
      "Reported history:\n- Fictional history statement\n\nRecorded observations:\n- Fictional observed statement",
  });
  expect(loadClinicalNote).toHaveBeenCalledWith(db, userId, { organizationId, appointmentId });
  expect(ai.mock.calls).toHaveLength(1);
  expect(JSON.stringify(ai.mock.calls)).not.toContain(appointmentId);
});
it.each([
  {
    items: [
      { index: 0, section: "Reported history" },
      { index: 0, section: "Recorded observations" },
    ],
  },
  {
    items: [
      { index: 0, section: "Reported history" },
      { index: 2, section: "Recorded observations" },
    ],
  },
  {
    items: [
      { index: 0, section: "Reported history", text: "invented" },
      { index: 1, section: "Recorded observations" },
    ],
  },
  { items: [{ index: 0, section: "Reported history" }] },
])("rejects invented, missing, duplicate, and out-of-range source data", (output) => {
  expect(organizeClinicalSource(["one", "two"], output)).toBeNull();
});
it("blocks note generation for denied or immutable visits", async () => {
  const ai = vi.fn();
  vi.mocked(loadClinicalNote).mockResolvedValueOnce({ ok: false, error: "denied" });
  expect((await organizePortalClinicalNote(db, userId, clinical, ai)).ok).toBe(false);
  vi.mocked(loadClinicalNote).mockResolvedValueOnce({
    ok: true,
    note: {
      appointmentId,
      clinicianNote: "x",
      patientSummary: "x",
      followUp: "",
      updatedAt: "x",
      publishedAt: "published",
    },
  });
  expect((await organizePortalClinicalNote(db, userId, clinical, ai)).ok).toBe(false);
  expect(ai).not.toHaveBeenCalled();
});
it("requires consent and refuses obvious identifying input", async () => {
  const ai = vi.fn();
  expect(
    (await organizePortalClinicalNote(db, userId, { ...clinical, fictionalOnly: false }, ai)).ok,
  ).toBe(false);
  expect(
    (
      await organizePortalClinicalNote(
        db,
        userId,
        { ...clinical, source: "Fictional note\nPT-12345" },
        ai,
      )
    ).ok,
  ).toBe(false);
  expect(hasContactLikeText("12-09-2000")).toBe(true);
  expect(hasContactLikeText("☎ 123 456 7890")).toBe(true);
  expect(ai).not.toHaveBeenCalled();
});
it("only sends anonymous status and ordinal information for pre-visit highlights", async () => {
  const ai = vi.fn(async (_system: string, _data: unknown, _user: string) => ({ indices: [1, 0] }));
  expect(
    await selectPortalPreVisitHighlights(db, userId, { organizationId, patientId }, ai, read),
  ).toEqual({ ok: true, factIds: ["visit:" + appointmentId, "registration"] });
  expect(ai.mock.calls[0]![1]).toEqual([
    { index: 0, category: "Registration", status: "complete" },
    { index: 1, category: "Completed visit", status: "completed" },
  ]);
});
it("denies unassigned patient and wrong role before model invocation", async () => {
  const ai = vi.fn();
  expect(
    (
      await selectPortalPreVisitHighlights(
        db,
        userId,
        { organizationId, patientId: userId },
        ai,
        read,
      )
    ).ok,
  ).toBe(false);
  vi.mocked(authorizedPortalRole).mockResolvedValue("patient");
  expect(
    (await selectPortalPreVisitHighlights(db, userId, { organizationId, patientId }, ai, read)).ok,
  ).toBe(false);
  expect(ai).not.toHaveBeenCalled();
});
it("rejects a fabricated pre-visit index", async () => {
  const ai = vi.fn(async () => ({ indices: [100] }));
  expect(
    (await selectPortalPreVisitHighlights(db, userId, { organizationId, patientId }, ai, read)).ok,
  ).toBe(false);
});
it("authorises staff and returns only an allowlisted receptionist intent", async () => {
  vi.mocked(authorizedPortalRole).mockResolvedValue("operations_staff");
  const ai = vi.fn(async () => ({ intent: "booking" }));
  expect(await classifyPortalReception(db, userId, reception, ai)).toEqual({
    ok: true,
    intent: "booking",
  });
  expect(ai).toHaveBeenCalledOnce();
  expect(
    (
      await classifyPortalReception(
        db,
        userId,
        reception,
        vi.fn(async () => ({ intent: "diagnose" })),
      )
    ).ok,
  ).toBe(false);
});
it("does not send exact phrases, numbers, or denied calls to the model", async () => {
  const ai = vi.fn();
  vi.mocked(authorizedPortalRole).mockResolvedValue("administrator");
  expect(
    await classifyPortalReception(db, userId, { ...reception, text: "Book an appointment" }, ai),
  ).toEqual({ ok: true, intent: "booking" });
  expect(
    (await classifyPortalReception(db, userId, { ...reception, text: "12-09-2000" }, ai)).ok,
  ).toBe(false);
  vi.mocked(authorizedPortalRole).mockResolvedValue("doctor");
  expect((await classifyPortalReception(db, userId, reception, ai)).ok).toBe(false);
  expect(ai).not.toHaveBeenCalled();
});
it("fails closed without leaking provider errors", async () => {
  const ai = vi.fn(async () => {
    throw new Error("secret token");
  });
  const result = await organizePortalClinicalNote(db, userId, clinical, ai);
  expect(result.ok).toBe(false);
  expect(JSON.stringify(result)).not.toContain("secret token");
});

it("uses a server-only configured key with a bounded JSON request, never user identifiers", async () => {
  vi.stubEnv("GROQ_API_KEY", "mock-key");
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: '{"intent":"hours"}' } }] }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    expect(await groqJson("Return JSON", { text: "fictional hours" }, userId)).toEqual({
      intent: "hours",
    });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, config] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(config.headers).toMatchObject({ Authorization: "Bearer mock-key" });
    expect(JSON.parse(String(config.body))).toMatchObject({
      response_format: { type: "json_object" },
      max_completion_tokens: 700,
    });
    expect(String(config.body)).not.toContain(userId);
    expect(config.signal).toBeInstanceOf(AbortSignal);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
