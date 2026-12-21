import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { authorizedPortalRole } from "@/lib/portal-access.server";
import {
  saveTestCall,
  identifyBookingPatient,
  saveLinkedCallback,
  changeSavedCallback,
} from "@/lib/portal-reception.server";
import { testCallMetadata, testCallRow, testCallSchema } from "@/lib/portal-reception";
import {
  defaultReceptionSettings,
  startCall,
  submitReceptionInput,
  endCall,
  requestCallback,
} from "@/lib/receptionist";

vi.mock("@/lib/portal-access.server", () => ({ authorizedPortalRole: vi.fn() }));
const org = "10000000-0000-4000-8000-000000000001";
const testId = "20000000-0000-4000-8000-000000000002";
const patientId = "30000000-0000-4000-8000-000000000003";
const callId = "40000000-0000-4000-8000-000000000004";
const cbId = "50000000-0000-4000-8000-000000000005";
const user = "staff-user";
const start = Date.parse("2026-12-21T03:30:00Z");
const input = testCallMetadata(
  org,
  endCall(
    submitReceptionInput(
      startCall(testId, defaultReceptionSettings, "busy", start),
      "What are the clinic opening hours?",
      "English",
      start + 1000,
    ),
    start + 2000,
  ),
  true,
)!;
const callbackInput = {
  organizationId: org,
  callId,
  patientId,
  reason: "Fictional callback",
  preferredTime: "Afternoon",
};
const success = (data: unknown) => ({ data, error: null });
const failed = { data: null, error: { message: "failed" } };
function mockDb(results: Array<{ data: unknown; error: unknown }>) {
  const queries: { table: string; chain: ReturnType<typeof makeChain> }[] = [];
  function makeChain() {
    const response = results.shift() ?? success(null);
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      like: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      in: vi.fn(() => chain),
      insert: vi.fn(() => chain),
      update: vi.fn(() => chain),
      single: vi.fn(async () => response),
      maybeSingle: vi.fn(async () => response),
    };
    return chain;
  }
  function query(table: string) {
    const chain = makeChain();
    queries.push({ table, chain });
    return chain;
  }
  const rpc = vi.fn((table: string) => query(table));
  const from = vi.fn(query);
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, queries, from, rpc };
}
beforeEach(() => {
  vi.mocked(authorizedPortalRole).mockReset().mockResolvedValue("operations_staff");
});

it("extracts only fixed metadata rather than raw caller text; requires explicit resolution", () => {
  expect(input).toMatchObject({ testId, status: "completed", topics: ["hours"], resolved: true });
  expect(JSON.stringify(input)).not.toContain("What are the clinic");
  expect(testCallRow(input)).toMatchObject({
    outcome: "resolved_by_ai",
    duration_seconds: 2,
    enquiry_category: "hours",
  });
  expect(testCallRow({ ...input, resolved: false }).outcome).toBeNull();
  expect(testCallSchema.safeParse({ ...input, transcript: "raw text" }).success).toBe(false);
});
it("does not claim a callback was scheduled before the callback row exists", () => {
  const call = requestCallback(
    startCall(testId, defaultReceptionSettings, "busy", start),
    start + 1000,
  );
  const metadata = testCallMetadata(org, call)!;
  expect(testCallRow(metadata)).toMatchObject({
    status: "callback",
    outcome: null,
    enquiry_category: "callback",
  });
});
it.each(["patient", "doctor", "management", null] as const)(
  "rejects call mutations for %s before touching any call rows",
  async (role) => {
    vi.mocked(authorizedPortalRole).mockResolvedValue(role);
    const { db, from, rpc } = mockDb([]);
    expect((await saveTestCall(db, user, input)).ok).toBe(false);
    expect((await saveLinkedCallback(db, user, callbackInput)).ok).toBe(false);
    expect(
      (
        await changeSavedCallback(db, user, {
          organizationId: org,
          callbackId: cbId,
          status: "resolved",
        })
      ).ok,
    ).toBe(false);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  },
);
it("saves one organisation-scoped test and checks the existing record on retry", async () => {
  const { db, queries } = mockDb([success(null), success({ id: callId }), success({ id: callId })]);
  expect(await saveTestCall(db, user, input)).toEqual({ ok: true, callId });
  expect(await saveTestCall(db, user, input)).toEqual({ ok: true, callId });
  expect(queries[0]!.chain.eq).toHaveBeenCalledWith("organization_id", org);
  expect(queries[1]!.chain.insert).toHaveBeenCalledWith(
    expect.objectContaining({ organization_id: org, status: "completed" }),
  );
  expect(queries[2]!.chain.insert).not.toHaveBeenCalled();
});
const callbackCall = {
  id: callId,
  status: "callback",
  language: "English",
  handover_notes: "Browser test call " + testId + " · Topics: callback",
};
it("links a callback only to the scoped saved call and current directory record", async () => {
  const { db, queries, rpc } = mockDb([
    success(callbackCall),
    success(null),
    success({ id: patientId, full_name: "Arjun Test", phone: "+12025550101" }),
    success({ id: cbId }),
    success({ id: callId }),
  ]);
  expect(await saveLinkedCallback(db, user, callbackInput)).toEqual({
    ok: true,
    callbackId: cbId,
    historyUpdated: true,
  });
  expect(rpc).toHaveBeenCalledWith("list_patient_directory", { p_organization_id: org });
  expect(queries[2]!.chain.eq).toHaveBeenCalledWith("id", patientId);
  expect(queries[3]!.chain.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      organization_id: org,
      call_id: callId,
      caller_name: "Arjun Test",
      caller_phone: "+12025550101",
    }),
  );
  expect(queries[4]!.chain.update).toHaveBeenCalledWith({ outcome: "callback_scheduled" });
});
it("blocks callback creation when the call or patient cannot be found", async () => {
  const missingCall = mockDb([success(null)]);
  expect((await saveLinkedCallback(missingCall.db, user, callbackInput)).ok).toBe(false);
  expect(missingCall.queries).toHaveLength(1);
  const missingPatient = mockDb([success(callbackCall), success(null), success(null)]);
  expect((await saveLinkedCallback(missingPatient.db, user, callbackInput)).ok).toBe(false);
  expect(missingPatient.queries).toHaveLength(3);
});
it("reports a saved callback separately from a failed history update and reuses the linked request on retry", async () => {
  const { db, queries } = mockDb([
    success(callbackCall),
    success(null),
    success({ id: patientId, full_name: "Arjun Test", phone: "+12025550101" }),
    success({ id: cbId }),
    failed,
    success(callbackCall),
    success({ id: cbId }),
    success({ id: callId }),
  ]);
  expect(await saveLinkedCallback(db, user, callbackInput)).toEqual({
    ok: true,
    callbackId: cbId,
    historyUpdated: false,
  });
  expect(await saveLinkedCallback(db, user, callbackInput)).toEqual({
    ok: true,
    callbackId: cbId,
    historyUpdated: true,
  });
  expect(queries.filter((q) => q.chain.insert.mock.calls.length)).toHaveLength(1);
});
it("closes only an open callback in the authorised organisation", async () => {
  const { db, queries } = mockDb([success({ id: cbId })]);
  expect(
    (
      await changeSavedCallback(db, user, {
        organizationId: org,
        callbackId: cbId,
        status: "resolved",
      })
    ).ok,
  ).toBe(true);
  expect(queries[0]!.chain.eq).toHaveBeenCalledWith("organization_id", org);
  expect(queries[0]!.chain.eq).toHaveBeenCalledWith("id", cbId);
  expect(queries[0]!.chain.in).toHaveBeenCalledWith("status", ["pending", "assigned"]);
});

it("matches exactly one patient in the authorised organisation and fails closed on incomplete results", async () => {
  const input = {
    organizationId: org,
    name: "Arjun Test",
    phone: "+12025550101",
    birthDate: "2000-08-12",
  };
  const eq = vi.fn();
  const select = vi.fn();
  const rpc = vi.fn(() => ({ eq }));
  eq.mockReturnValue({ select });
  const db = { rpc } as unknown as SupabaseClient<Database>;
  select.mockResolvedValueOnce({
    data: [{ id: patientId, phone: "+1 202 555 0101", full_name: " arjun   TEST " }],
    error: null,
    count: 1,
  });
  expect(await identifyBookingPatient(db, user, input)).toEqual({ ok: true, patientId });
  expect(rpc).toHaveBeenCalledWith(
    "list_patient_directory",
    { p_organization_id: org },
    { count: "exact" },
  );
  expect(eq).toHaveBeenCalledWith("dob", "2000-08-12");
  expect(select).toHaveBeenCalledWith("id,phone,full_name");
  select.mockResolvedValueOnce({
    data: [{ id: patientId, phone: input.phone, full_name: "Other Name" }],
    error: null,
    count: 1,
  });
  expect((await identifyBookingPatient(db, user, input)).ok).toBe(false);
  select.mockResolvedValueOnce({
    data: [
      { id: patientId, phone: input.phone, full_name: "Arjun Test" },
      { id: callId, phone: input.phone, full_name: "Other Name" },
    ],
    error: null,
    count: 2,
  });
  expect(await identifyBookingPatient(db, user, input)).toEqual({ ok: true, patientId });

  select.mockResolvedValueOnce({
    data: [
      { id: patientId, phone: input.phone, full_name: "Arjun Test" },
      { id: callId, phone: input.phone, full_name: "Arjun Test" },
    ],
    error: null,
    count: 2,
  });
  expect((await identifyBookingPatient(db, user, input)).ok).toBe(false);
  select.mockResolvedValueOnce({
    data: [{ id: patientId, phone: input.phone, full_name: "Arjun Test" }],
    error: null,
    count: 2,
  });
  expect((await identifyBookingPatient(db, user, input)).ok).toBe(false);
  rpc.mockClear();
  vi.mocked(authorizedPortalRole).mockResolvedValue("doctor");
  expect((await identifyBookingPatient(db, user, input)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
