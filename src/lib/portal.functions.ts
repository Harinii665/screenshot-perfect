import { adminChange } from "./portal-admin";
import { applyAdminChange } from "./portal-admin.server";
import { bookingIdentitySchema } from "./portal-conversation";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import type { ActionResult, PortalData } from "./portal-types";
import { loadPortal, safeMessage } from "./portal.server";
import {
  savePortalBooking,
  savePortalAppointmentChange,
  readPortalAvailability,
} from "./portal-appointments.server";

import type { MonthAvailability } from "./portal-appointments";
import { savePatientRegistration, savePatientPhone } from "./portal-registration.server";
import { patientRegistrationSchema, patientPhoneUpdateSchema } from "./portal-registration";
import { savePortalConsultationChange } from "./portal-consultation.server";
import {
  verifyPortalRegistration,
  checkInPortalVisit,
  placePortalVisitInQueue,
} from "./portal-visit.server";

import { testCallSchema, linkedCallbackSchema, callbackChangeSchema } from "./portal-reception";
import {
  saveTestCall,
  saveLinkedCallback,
  changeSavedCallback,
  identifyBookingPatient,
} from "./portal-reception.server";

import {
  clinicalNoteKeySchema,
  clinicalNoteWriteSchema,
  clinicalNotePublishSchema,
} from "./portal-documentation";
import {
  loadClinicalNote,
  saveClinicalNoteDraft,
  publishClinicalNote,
  loadPublishedVisitSummaries,
} from "./portal-documentation.server";

import {
  clinicalAssistantInput,
  preVisitAssistantInput,
  receptionAssistantInput,
} from "./portal-ai";
import {
  organizePortalClinicalNote,
  selectPortalPreVisitHighlights,
  classifyPortalReception,
} from "./portal-ai.server";

import { patientAssistantInput } from "./portal-patient-assistant";
import { answerPortalPatient } from "./portal-patient-assistant.server";

import { reminderInput } from "./portal-notifications";
import { loadPatientReminders } from "./portal-notifications.server";

const ROLES = ["patient", "doctor", "operations_staff", "management", "administrator"] as const;

/** Every function here validates the caller's Supabase session and runs the query as that user. */
export const getPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ organizationId: z.uuid().optional() }).parse(d))
  .handler(async ({ data, context }): Promise<PortalData> =>
    loadPortal(context.supabase, context.userId, data.organizationId),
  );

export const acceptInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> => {
    const { error } = await context.supabase.rpc("accept_invitation", { p_token: data.token });
    if (error)
      return { ok: false, error: safeMessage(error, "The invitation could not be accepted.") };
    return { ok: true };
  });

export const createInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        organizationId: z.uuid(),
        email: z.email().max(254),
        role: z.enum(ROLES),
        recordId: z.uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ActionResult<{ token: string }>> => {
    const { data: rows, error } = await context.supabase.rpc("create_invitation", {
      p_organization_id: data.organizationId,
      p_email: data.email,
      p_role: data.role,
      ...(data.role === "patient" && data.recordId ? { p_patient_id: data.recordId } : {}),
      ...(data.role === "doctor" && data.recordId ? { p_practitioner_id: data.recordId } : {}),
    });
    const token = rows?.[0]?.token;
    if (error || !token)
      return {
        ok: false,
        error: error
          ? safeMessage(error, "The invitation could not be created.")
          : "The invitation could not be created.",
      };
    return { ok: true, token };
  });

export const revokeInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ invitationId: z.uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> => {
    const { error } = await context.supabase.rpc("revoke_invitation", {
      p_invitation_id: data.invitationId,
    });
    if (error)
      return { ok: false, error: safeMessage(error, "The invitation could not be revoked.") };
    return { ok: true };
  });

export const bookPortalAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        organizationId: z.uuid(),
        patientId: z.uuid(),
        practitionerId: z.uuid(),
        startsAt: z.iso.datetime(),
        type: z.string().trim().min(1).max(120),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ActionResult<{ appointmentId: string }>> =>
    savePortalBooking(context.supabase, context.userId, data),
  );

export const changePortalAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        organizationId: z.uuid(),
        appointmentId: z.uuid(),
        status: z.enum(["confirmed", "cancelled"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ActionResult> =>
    savePortalAppointmentChange(context.supabase, context.userId, data),
  );

export const registerPortalPatient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => patientRegistrationSchema.parse(d))
  .handler(
    async ({ data, context }): Promise<ActionResult<{ patientId: string; recordNumber: string }>> =>
      savePatientRegistration(context.supabase, context.userId, data),
  );

export const updatePortalPatientPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => patientPhoneUpdateSchema.parse(d))
  .handler(async ({ data, context }): Promise<ActionResult<{ phone: string }>> =>
    savePatientPhone(context.supabase, context.userId, data),
  );

export const getPortalAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        organizationId: z.uuid(),
        practitionerId: z.uuid(),
        patientId: z.uuid(),
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ActionResult<MonthAvailability>> =>
    readPortalAvailability(context.supabase, context.userId, data),
  );

export const verifyPortalPatient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ organizationId: z.uuid(), patientId: z.uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> =>
    verifyPortalRegistration(context.supabase, context.userId, data),
  );

const visitAction = z.object({ organizationId: z.uuid(), appointmentId: z.uuid() });

export const checkInPortalAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => visitAction.parse(d))
  .handler(async ({ data, context }): Promise<ActionResult<{ queueToken: string }>> =>
    checkInPortalVisit(context.supabase, context.userId, data),
  );

export const markPortalAppointmentWaiting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => visitAction.parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> =>
    placePortalVisitInQueue(context.supabase, context.userId, data),
  );

export const changePortalConsultation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    visitAction.extend({ status: z.enum(["in_consultation", "completed"]) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<ActionResult> =>
    savePortalConsultationChange(context.supabase, context.userId, data),
  );

export const logPortalTestCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => testCallSchema.parse(d))
  .handler(async ({ data, context }) => saveTestCall(context.supabase, context.userId, data));

export const createPortalLinkedCallback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => linkedCallbackSchema.parse(d))
  .handler(async ({ data, context }) => saveLinkedCallback(context.supabase, context.userId, data));

export const updatePortalCallback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => callbackChangeSchema.parse(d))
  .handler(async ({ data, context }) =>
    changeSavedCallback(context.supabase, context.userId, data),
  );

export const matchPortalBookingPatient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => bookingIdentitySchema.parse(d))
  .handler(async ({ data, context }) =>
    identifyBookingPatient(context.supabase, context.userId, data),
  );

// Clinical content is requested only from the authorized, dedicated endpoints,
// never included in the generic workspace payload or public demo store.
export const getPortalClinicalNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clinicalNoteKeySchema.parse(d))
  .handler(async ({ data, context }) => loadClinicalNote(context.supabase, context.userId, data));

export const savePortalClinicalNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clinicalNoteWriteSchema.parse(d))
  .handler(async ({ data, context }) =>
    saveClinicalNoteDraft(context.supabase, context.userId, data),
  );

export const publishPortalClinicalNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clinicalNotePublishSchema.parse(d))
  .handler(async ({ data, context }) =>
    publishClinicalNote(context.supabase, context.userId, data),
  );

export const getPortalPublishedVisitSummaries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ organizationId: z.uuid() }).strict().parse(d))
  .handler(async ({ data, context }) =>
    loadPublishedVisitSummaries(context.supabase, context.userId, data.organizationId),
  );

// Optional AI assistance: the caller is independently authorized on the server.
// No model output can invoke a write, publish, appointment or registration RPC.
export const organizePortalClinicalDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clinicalAssistantInput.parse(d))
  .handler(async ({ data, context }) =>
    organizePortalClinicalNote(context.supabase, context.userId, data),
  );

export const getPortalPreVisitHighlights = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => preVisitAssistantInput.parse(d))
  .handler(async ({ data, context }) =>
    selectPortalPreVisitHighlights(context.supabase, context.userId, data),
  );

export const understandPortalReception = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => receptionAssistantInput.parse(d))
  .handler(async ({ data, context }) =>
    classifyPortalReception(context.supabase, context.userId, data),
  );

// Read-only patient assistant: no patient ID or model-generated database query is accepted.
export const askPortalPatientAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => patientAssistantInput.parse(d))
  .handler(async ({ data, context }) =>
    answerPortalPatient(context.supabase, context.userId, data),
  );

export const getPortalPatientReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => reminderInput.parse(d))
  .handler(async ({ data, context }) =>
    loadPatientReminders(context.supabase, context.userId, data),
  );

export const changePortalAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminChange.parse(input))
  .handler(async ({ data, context }): Promise<ActionResult> =>
    applyAdminChange(context.supabase, context.userId, data),
  );

import { visitRequest } from "./visit-actions";
import { runVisit } from "./visit-actions.server";
export const portalVisitAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => visitRequest.parse(d))
  .handler(async ({ data, context }) => runVisit(context.supabase, context.userId, data));
