import { describe, expect, it } from "vitest";
import { initialAppointments, DEMO_TODAY } from "../data/mock";
import { applyVisitAction, queuePosition, type VisitAction } from "../lib/visit-flow";

const target = "APT-30105";
function advance(appointments: typeof initialAppointments, id: string, action: VisitAction, date = DEMO_TODAY) {
  const result = applyVisitAction(appointments,id,action,date);
  if (!result.ok) throw new Error(result.error);
  return result.appointments;
}
describe("fictional visit journey", () => {
  it("requires review before check-in and prevents duplicate check-in", () => {
    expect(applyVisitAction(initialAppointments,target,"check-in",DEMO_TODAY).ok).toBe(false);
    let state = advance(initialAppointments,target,"submit-registration");
    expect(applyVisitAction(state,target,"check-in",DEMO_TODAY).ok).toBe(false);
    state = advance(state,target,"review-registration");
    expect(applyVisitAction(state,target,"check-in","2026-12-18").ok).toBe(false);
    state = advance(state,target,"check-in");
    const arrived = state.find(a => a.id === target)!;
    expect(arrived.status).toBe("Waiting");
    expect(arrived.queueToken).toMatch(/^Q-/);
    expect(queuePosition(state,arrived)).toBe(2);
    expect(applyVisitAction(state,target,"check-in",DEMO_TODAY).ok).toBe(false);
    expect(initialAppointments.find(a => a.id === target)?.status).toBe("Confirmed");
  });
  it("enforces first-in queue and one active consultation per doctor", () => {
    let state = advance(initialAppointments,target,"review-registration");
    state = advance(state,target,"check-in");
    expect(applyVisitAction(state,target,"start-consultation",DEMO_TODAY).ok).toBe(false);
    expect(applyVisitAction(state,"APT-30104","start-consultation",DEMO_TODAY).ok).toBe(false);
    state = advance(state,"APT-30103","complete");
    state = advance(state,"APT-30104","start-consultation");
    expect(applyVisitAction(state,target,"start-consultation",DEMO_TODAY).ok).toBe(false);
    state = advance(state,"APT-30104","complete");
    state = advance(state,target,"start-consultation");
    state = advance(state,target,"complete");
    expect(state.find(a => a.id === target)?.status).toBe("Completed");
    expect(queuePosition(state,state.find(a => a.id === target)!)).toBeNull();
  });
  it("issues distinct tokens and excludes other practitioners from position", () => {
    let state = advance(initialAppointments,target,"review-registration");
    state = advance(state,target,"check-in");
    state = advance(state,"APT-30109","review-registration");
    state = advance(state,"APT-30109","check-in");
    const a = state.find(a => a.id === target)!;
    const b = state.find(a => a.id === "APT-30109")!;
    expect(a.queueToken).not.toBe(b.queueToken);
    expect(queuePosition(state,b)).toBe(1);
    expect(queuePosition(state,a)).toBe(2);
  });
  it("rejects terminal visits and unknown IDs", () => {
    expect(applyVisitAction(initialAppointments,"APT-30112","review-registration",DEMO_TODAY).ok).toBe(false);
    expect(applyVisitAction(initialAppointments,target,"complete",DEMO_TODAY).ok).toBe(false);
    expect(applyVisitAction(initialAppointments,"missing","check-in",DEMO_TODAY).ok).toBe(false);
  });
});
