import { it, expect, vi, afterEach } from "vitest";
import { extractIndex, planReminder, care, type Plan } from "@/lib/continuity";
import { careAction } from "@/lib/continuity.functions";
import { voice } from "@/lib/voice-client";
vi.mock("@/lib/continuity.functions", () => ({ careAction: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "fake-session" } } }) },
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
});
it("preserves page attribution, exact units and negation", () => {
  expect(extractIndex(["Heading\nNo medication recorded", "Test 2.4 mg"])).toEqual([
    { page: 1, line: "No medication recorded" },
    { page: 2, line: "Test 2.4 mg" },
  ]);
});
it("limits excerpts without dropping original source text", () => {
  const pages = ["1\n".repeat(50)];
  expect(extractIndex(pages)).toHaveLength(12);
  expect(pages[0]).toHaveLength(100);
});
it.each(["Recommended", "Scheduled", "Overdue", "Completed", "In progress"])(
  "shows only actionable reminders for %s",
  (state) => {
    expect(planReminder({ state } as Plan)).toBe(
      ["Recommended", "Scheduled", "Overdue"].includes(state),
    );
  },
);
it("preserves the intended action when attaching an existing appointment", async () => {
  vi.mocked(careAction).mockResolvedValueOnce('"existing"');
  expect(await care("org", "attach", { op: "book", target: "existing" })).toBe("existing");
  expect(careAction).toHaveBeenCalledWith({
    data: { org: "org", body: JSON.stringify({ op: "attach", target: "existing" }) },
  });
});
it("uses the session in a private voice call and keeps demo access separate", async () => {
  const fetcher = vi.fn().mockImplementation(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetcher);
  const org = "11223344-2233-4455-8822-123456789012";
  for (const c of ["org:" + org, "demo"])
    await voice(c, "English", { action: "check" }, new AbortController().signal);
  expect(fetcher.mock.calls[0]?.[1].headers).toMatchObject({
    Authorization: "Bearer fake-session",
    "x-voice-org": org,
  });
  expect(fetcher.mock.calls[0]?.[1].headers).not.toHaveProperty("x-demo-code");
  expect(fetcher.mock.calls[1]?.[1].headers).not.toHaveProperty("Authorization");
});
