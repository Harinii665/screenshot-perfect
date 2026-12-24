import { z } from "zod";

const language = z.enum(["English", "Telugu", "Hindi"]);
const greeting = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v.length + (v.match(/\{clinic\}/g)?.length ?? 0) * 112 <= 600);
const role = z.enum(["operations_staff", "management", "administrator", "patient", "doctor"]);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const adminChange = z
  .discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("reception"),
      organizationId: z.uuid(),
      version: z.iso.datetime({ offset: true }),
      mode: z.enum(["hybrid", "ai", "human"]),
      timeout: z.number().int().min(5).max(120),
      languages: z.array(language).min(1).max(3),
      defaultLanguage: language,
      greetings: z.strictObject({ English: greeting, Hindi: greeting, Telugu: greeting }),
      overflow: z.boolean(),
      afterHours: z.boolean(),
      handover: z.boolean(),
      callback: z.boolean(),
      languageSwitch: z.boolean(),
    }),
    z.strictObject({
      kind: z.literal("membership"),
      organizationId: z.uuid(),
      membershipId: z.uuid(),
      previousRole: role,
      previousActive: z.boolean(),
      role,
      active: z.boolean(),
    }),
    z.strictObject({
      kind: z.literal("hours"),
      organizationId: z.uuid(),
      version: z.iso.datetime({ offset: true }),
      opens: clock,
      closes: clock,
      days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    }),
  ])
  .refine((change) => {
    if (change.kind === "reception")
      return (
        new Set(change.languages).size === change.languages.length &&
        change.languages.includes(change.defaultLanguage)
      );
    if (change.kind === "hours")
      return change.opens < change.closes && new Set(change.days).size === change.days.length;
    if (change.role === change.previousRole) return change.active !== change.previousActive;
    return ![change.role, change.previousRole].some((r) => r === "patient" || r === "doctor");
  });
export type AdminChange = z.infer<typeof adminChange>;
