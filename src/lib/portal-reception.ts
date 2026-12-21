import { z } from "zod";
import type { AppRole, PortalWorkspace } from "./portal-types";
import {
  defaultReceptionSettings,
  receptionLanguages,
  summarizeReception,
  terminal,
  validClinicProfile,
  type DemoCall,
  type Language,
  type ReceptionSettings,
} from "./receptionist";

export const canManageCalls = (role: AppRole) =>
  role === "operations_staff" || role === "administrator";

export const browserTestPrefix = "Browser test call ";
export const isBrowserTest = (notes: string | null) => !!notes?.startsWith(browserTestPrefix);
export const bookedDuringCall = (notes: string | null) =>
  !!notes?.includes(" · Appointment booked during call");
export const uncertainCallBooking = (notes: string | null) =>
  !!notes?.includes(" · Appointment booking unconfirmed");
export const browserTestSummary = (notes: string | null) =>
  isBrowserTest(notes) ? notes!.replace(/^Browser test call [\da-f-]+ · /, "") : notes;

export function privateReceptionSettings(
  clinic: PortalWorkspace["clinic"],
): ReceptionSettings | null {
  if (!clinic) return null;
  const languages = receptionLanguages.filter((language) => clinic.languages.includes(language));
  const routing = clinic.reception;
  const defaultLanguage = languages.includes(routing?.defaultLanguage as Language)
    ? (routing!.defaultLanguage as Language)
    : languages[0];
  if (!defaultLanguage) return null;
  const profile = {
    name: clinic.name,
    opens: clinic.opensAt,
    closes: clinic.closesAt,
    days: clinic.workingDays,
    languages,
    defaultLanguage,
    greetings: {
      English: routing?.greetings.English ?? "",
      Telugu: routing?.greetings.Telugu ?? "",
      Hindi: routing?.greetings.Hindi ?? "",
    },
  };
  if (!validClinicProfile(profile)) return null;
  return {
    ...defaultReceptionSettings,
    ...(routing
      ? {
          mode: routing.mode,
          timeout: routing.timeout,
          overflow: routing.overflow,
          afterHours: routing.afterHours,
          languageSwitch: routing.languageSwitch,
          handover: routing.handover,
          callback: routing.callback,
        }
      : {}),
    profile,
  };
}

const languages = z.enum(["English", "Telugu", "Hindi"]);
const topics = z.enum(["hours", "booking", "staff", "callback", "unknown"]);
export const testCallSchema = z
  .object({
    organizationId: z.uuid(),
    testId: z.uuid(),
    startedAt: z.iso.datetime(),
    endedAt: z.iso.datetime(),
    status: z.enum(["completed", "missed", "callback"]),
    language: languages,
    scenario: z.enum(["normal", "busy", "closed"]),
    mode: z.enum(["hybrid", "ai", "human"]),
    aiHandled: z.boolean(),
    humanHandled: z.boolean(),
    transferRequested: z.boolean(),
    resolved: z.boolean(),
    topics: z.array(topics).max(5),
    bookedDuringCall: z.boolean().optional(),
    bookingUncertain: z.boolean().optional(),
  })
  .strict()
  .refine((data) => {
    const duration = Date.parse(data.endedAt) - Date.parse(data.startedAt);
    return (
      duration >= 0 &&
      duration <= 86400000 &&
      (data.status !== "callback" || data.aiHandled) &&
      (!data.transferRequested || data.aiHandled)
    );
  }, "Invalid call metadata");
export type TestCall = z.infer<typeof testCallSchema>;

export function testCallMetadata(
  organizationId: string,
  call: DemoCall,
  resolved = false,
): TestCall | null {
  if (!terminal(call.status) || call.ended === undefined) return null;
  const result = testCallSchema.safeParse({
    organizationId,
    testId: call.id,
    startedAt: new Date(call.started).toISOString(),
    endedAt: new Date(call.ended).toISOString(),
    status: call.status,
    language: call.language,
    scenario: call.scenario,
    mode: call.settings.mode,
    aiHandled: call.aiHandled,
    humanHandled: call.humanHandled,
    transferRequested: call.transferRequested,
    resolved,
    topics: summarizeReception(call).topics,
    bookedDuringCall: !!call.bookingId,
    bookingUncertain: !!call.bookingUncertain,
  });
  return result.success ? result.data : null;
}

export function testCallRow(call: TestCall) {
  const category =
    call.status === "callback"
      ? "callback"
      : call.topics.includes("booking")
        ? "booking"
        : call.transferRequested || call.topics.includes("staff")
          ? "staff_handover"
          : call.topics.includes("hours")
            ? "hours"
            : "general";
  // Ending a call does not prove an appointment, callback or other enquiry was resolved.
  const outcome =
    call.status === "missed"
      ? "missed"
      : call.status === "callback"
        ? null
        : call.resolved && call.humanHandled
          ? "resolved_by_staff"
          : call.resolved && call.aiHandled
            ? "resolved_by_ai"
            : call.transferRequested && call.humanHandled
              ? "transferred"
              : null;
  return {
    organization_id: call.organizationId,
    started_at: call.startedAt,
    ended_at: call.endedAt,
    status: call.status,
    language: call.language,
    scenario: call.scenario,
    routing_mode: call.mode,
    enquiry_category: category as "callback" | "booking" | "staff_handover" | "hours" | "general",
    outcome: outcome as "missed" | "resolved_by_staff" | "resolved_by_ai" | "transferred" | null,
    handover_requested: call.transferRequested,
    duration_seconds: Math.floor((Date.parse(call.endedAt) - Date.parse(call.startedAt)) / 1000),
    handover_notes:
      browserTestPrefix +
      call.testId +
      " · Topics: " +
      ([...new Set(call.topics)].sort().join(", ") || "none") +
      (call.bookedDuringCall
        ? " · Appointment booked during call"
        : call.bookingUncertain
          ? " · Appointment booking unconfirmed"
          : ""),
  };
}

export const linkedCallbackSchema = z
  .object({
    organizationId: z.uuid(),
    callId: z.uuid(),
    patientId: z.uuid(),
    preferredTime: z.string().trim().max(120),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const callbackChangeSchema = z
  .object({
    organizationId: z.uuid(),
    callbackId: z.uuid(),
    status: z.enum(["resolved", "cancelled"]),
  })
  .strict();
