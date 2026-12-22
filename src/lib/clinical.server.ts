import { z } from "zod";
import { readBoundedBody, RequestBodyTooLarge } from "./bounded-request.server";
import { recordFacts, validateHighlights } from "./clinical";

let started = 0;
let requests = 0;
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function clinicalSummaryRequest(request: Request) {
  if (request.method !== "POST") return reply({}, 405);
  const code = process.env["SEVANYA_DEMO_CODE"];
  const key = process.env["GROQ_API_KEY"];
  if (!code || code.length < 16 || !key) return reply({}, 503);
  if (request.headers.get("x-demo-code") !== code) return reply({}, 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply({}, 400);
  if (Number(request.headers.get("content-length")) > 512) return reply({}, 413);
  let raw: string;
  try {
    raw = new TextDecoder().decode(await readBoundedBody(request, 512));
  } catch (error) {
    return reply({}, error instanceof RequestBodyTooLarge ? 413 : 400);
  }
  const input = z
    .object({ patientId: z.string().regex(/^PT-\d{5}$/) })
    .strict()
    .safeParse(
      (() => {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      })(),
    );
  if (!input.success) return reply({}, 400);
  // Source data comes from our static fictional records, never from user-entered notes.
  const facts = recordFacts(input.data.patientId);
  if (!facts.length) return reply({}, 404);
  if (Date.now() - started >= 60000) {
    started = Date.now();
    requests = 0;
  }
  if (++requests > 15) return reply({}, 429);
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: "qwen/qwen3.8-27b",
        reasoning_effort: "none",
        reasoning_format: "hidden",
        temperature: 0,
        max_completion_tokens: 180,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              'Organize this fictional record for a clinician\'s pre-visit review. Choose up to five useful fact IDs, emphasizing recorded allergies, open coordination items, and recorded history. Return only JSON: { "highlights": ["fact-id"] }. Do not generate any medical claims or advice.',
          },
          { role: "user", content: JSON.stringify(facts) },
        ],
      }),
    });
    if (!response.ok) return reply({}, 502);
    const data = await response.json();
    const parsed = JSON.parse(data.choices[0].message.content);
    const highlights = validateHighlights(facts, parsed.highlights);
    if (!highlights) return reply({}, 502);
    return reply({ highlights: highlights.map((f) => f.id) });
  } catch {
    return reply({}, 502);
  }
}
