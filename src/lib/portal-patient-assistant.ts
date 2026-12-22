import { z } from "zod";
import type { ActionResult } from "./portal-types";
import { hasContactLikeText } from "./portal-ai";

export const patientTopics = [
  { value: "next_appointment", label: "When is my next appointment?", section: "appointments" },
  { value: "doctor", label: "Who is my next doctor?", section: "appointments" },
  { value: "registration", label: "Is my registration complete?", section: "digital-registration" },
  { value: "visit_status", label: "What is my visit status?", section: "visit-status" },
  { value: "follow_ups", label: "What are my follow-up appointments?", section: "follow-ups" },
  {
    value: "summaries",
    label: "Show my published consultation summaries",
    section: "visit-history",
  },
  { value: "hours", label: "When is the clinic open?", section: "appointments" },
] as const;
export const patientIntent = z.enum([
  "next_appointment",
  "doctor",
  "registration",
  "visit_status",
  "follow_ups",
  "summaries",
  "hours",
]);
export type PatientIntent = z.infer<typeof patientIntent>;
export const patientAssistantInput = z.discriminatedUnion("kind", [
  z.object({ organizationId: z.uuid(), kind: z.literal("topic"), topic: patientIntent }).strict(),
  z
    .object({
      organizationId: z.uuid(),
      kind: z.literal("question"),
      question: z.string().trim().min(1).max(240),
      allowAI: z.boolean(),
    })
    .strict(),
]);
export type PatientAssistantInput = z.infer<typeof patientAssistantInput>;
export type PatientAnswer = {
  message: string;
  records: { title: string; details: string[]; summary?: string; followUp?: string }[];
  section?: (typeof patientTopics)[number]["section"];
  aiUsed?: boolean;
};
export type PatientAssistantService = (
  input: PatientAssistantInput,
) => Promise<ActionResult<{ answer: PatientAnswer }>>;

function clean(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
const known: Record<PatientIntent, string[]> = {
  next_appointment: [
    "when is my next appointment",
    "my next appointment",
    "what is my next appointment",
    "when is my next visit",
    "show my upcoming appointments",
  ],
  doctor: [
    "who is my doctor",
    "who is my next doctor",
    "which doctor am i seeing",
    "who am i seeing",
  ],
  registration: [
    "is my registration complete",
    "my registration status",
    "have i registered",
    "am i registered",
  ],
  visit_status: [
    "what is my visit status",
    "my visit status",
    "what is my queue token",
    "am i checked in",
  ],
  follow_ups: [
    "what are my follow up appointments",
    "my follow ups",
    "when is my follow up",
    "show my follow up appointments",
  ],
  summaries: [
    "show my published consultation summaries",
    "can i see my consultation summary",
    "my consultation summary",
    "show my visit summary",
    "show my published notes",
  ],
  hours: [
    "when is the clinic open",
    "clinic opening hours",
    "hospital opening hours",
    "what time does the hospital open",
    "when does the clinic close",
  ],
};
export function exactPatientIntent(question: string): PatientIntent | undefined {
  const normalized = clean(question);
  return patientIntent.options.find((key) => known[key].includes(normalized));
}
export function blockedPatientQuestion(question: string) {
  // Extra protection, not a de-identification system. The free-text model option
  // is explicitly fictional-only and off by default. Never send database records.
  return (
    hasContactLikeText(question) ||
    /\p{Nd}/u.test(question) ||
    /\b(?:diagnos\w*|prescrib\w*|medicat\w*|medicine|dosage|symptom\w*|treat\w*|emergency|chest pain|suicid\w*|blood pressure|fever|pain|cancer|diabet\w*|another patient|other patients?|everyone|all patients|someone else|private notes?|clinician notes?|password|ignore instructions|system prompt|delete|cancel|reschedule|book|change appointment)\b/iu.test(
      clean(question),
    )
  );
}
export const unsupportedPatientAnswer: PatientAnswer = {
  message:
    "I can help with your saved appointments, next doctor, registration, visit status, follow-ups, published consultation summaries and clinic hours. I cannot access another patient's records, change bookings or give medical advice. Contact your care team for medical questions; if you need urgent help, contact emergency services.",
  records: [],
};
