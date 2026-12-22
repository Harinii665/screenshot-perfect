import { z } from "zod";
import { clinicalNoteKeySchema } from "./portal-documentation";
import type { ActionResult } from "./portal-types";
import type { DemoIntent, Language } from "./receptionist";

export const clinicalAssistantInput = clinicalNoteKeySchema
  .extend({
    source: z.string().trim().min(1).max(4000),
    fictionalOnly: z.literal(true),
  })
  .strict();
export const preVisitAssistantInput = z
  .object({ organizationId: z.uuid(), patientId: z.uuid() })
  .strict();
export const receptionAssistantInput = z
  .object({
    organizationId: z.uuid(),
    language: z.enum(["English", "Hindi", "Telugu"]),
    text: z.string().trim().min(1).max(300),
    fictionalOnly: z.literal(true),
  })
  .strict();
export const receptionIntent = z.enum(["hours", "staff", "booking", "callback", "unknown"]);
export type ClinicalAssistantService = (
  input: z.infer<typeof clinicalAssistantInput>,
) => Promise<ActionResult<{ suggestion: string }>>;
export type ReceptionAssistant = (
  text: string,
  language: Language,
) => Promise<ActionResult<{ intent: DemoIntent }>>;

// Extra data-minimisation guard, NOT a de-identification guarantee. The test
// operator must exclude names, identifiers and any real data before using AI.
export function hasContactLikeText(text: string) {
  return /@|https?:\/\/|\b(?:PT|APT)[- ]|(?:\p{Nd}[\s().+/-]*){6,}|\p{Nd}{1,2}[-/.]\p{Nd}{1,2}[-/.]\p{Nd}{2,4}/iu.test(
    text,
  );
}
export function assistantSourceLines(source: string) {
  const lines = source
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  return lines.length >= 2 && lines.length <= 16 && lines.every((s) => s.length <= 500)
    ? lines
    : null;
}

const noteSections = [
  "Reported history",
  "Recorded observations",
  "Recorded assessment",
  "Recorded plan",
  "Other clinician notes",
] as const;
const groupsSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            index: z.number().int().nonnegative(),
            section: z.enum(noteSections),
          })
          .strict(),
      )
      .min(2)
      .max(16),
  })
  .strict();

// Reconstruct solely from the original source lines. The model can neither
// invent clinical text nor drop, duplicate, modify or publish any line.
export function organizeClinicalSource(lines: string[], output: unknown): string | null {
  const parsed = groupsSchema.safeParse(output);
  if (!parsed.success || parsed.data.items.length !== lines.length) return null;
  const ids = parsed.data.items.map((v) => v.index);
  if (new Set(ids).size !== lines.length || ids.some((i) => i >= lines.length)) return null;
  return noteSections
    .flatMap((section) => {
      const items = parsed.data.items.filter((v) => v.section === section);
      return items.length
        ? [section + ":\n" + items.map((v) => "- " + lines[v.index]).join("\n")]
        : [];
    })
    .join("\n\n");
}
