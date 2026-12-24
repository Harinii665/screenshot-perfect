import { z } from "zod";
const scope = { organizationId: z.uuid() };
const visit = {
  ...scope,
  appointmentId: z.uuid(),
  expectedStart: z.iso.datetime({ offset: true }),
};
export const visitRequest = z.discriminatedUnion("kind", [
  z.strictObject({ ...scope, kind: z.literal("list") }),
  z.strictObject({
    ...visit,
    kind: z.enum(["submit", "review"]),
    version: z.iso.datetime({ offset: true }),
  }),
  z.strictObject({ ...visit, kind: z.literal("move"), startsAt: z.iso.datetime({ offset: true }) }),
]);
export const visitRows = z.array(
  z.object({
    id: z.uuid(),
    status: z.enum(["scheduled", "confirmed", "checked_in", "waiting"]),
    start: z.iso.datetime({ offset: true }),
    version: z.iso.datetime({ offset: true }),
    token: z.string().nullable(),
    name: z.string(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    registration: z.enum(["Not submitted", "Details changed", "Submitted", "Reviewed"]),
    position: z.number().int().positive().nullable(),
  }),
);
export type VisitRow = z.infer<typeof visitRows>[number];
