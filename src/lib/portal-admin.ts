import { z } from "zod";

const role = z.enum(["operations_staff", "management", "administrator", "patient", "doctor"]);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const adminChange = z
  .discriminatedUnion("kind", [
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
    if (change.kind === "hours")
      return change.opens < change.closes && new Set(change.days).size === change.days.length;
    if (change.role === change.previousRole) return change.active !== change.previousActive;
    return ![change.role, change.previousRole].some((r) => r === "patient" || r === "doctor");
  });
export type AdminChange = z.infer<typeof adminChange>;
