import { describe, expect, it, vi } from "vitest";
import {
  defaultAppointmentFilters,
  filterPortalAppointments,
  type AppointmentFilters,
  type PortalAppointment,
} from "@/lib/portal-appointment-search";
import { readPortalRecords } from "@/lib/portal-records.server";

const now = new Date("2026-12-20T19:00:00Z"); // Monday 21 December, 00:30 in India
const base = {
  id: "a",
  type: "Consultation",
  status: "confirmed",
  location: "Room 1",
  patientName: "Arjun Test",
  patientRecordNumber: "PT-123",
  practitionerName: "Dr. Elena Marsh",
  practitionerId: "doctor-a",
  departmentId: "dept-a",
  departmentName: "General Medicine",
  startsAt: "2026-12-21T03:30:00Z",
};
const appointments: PortalAppointment[] = [
  base,
  {
    ...base,
    id: "b",
    patientName: "Priya Test",
    patientRecordNumber: "PT-456",
    startsAt: "2026-12-22T03:30:00Z",
    status: "scheduled",
  },
  {
    ...base,
    id: "c",
    patientName: "Arjun Test",
    patientRecordNumber: "PT-789",
    practitionerName: "Dr. Hana",
    practitionerId: "doctor-b",
    departmentName: "Orthopaedics",
    departmentId: "dept-b",
    startsAt: "2026-12-20T10:30:00Z",
    status: "completed",
  },
  { ...base, id: "d", startsAt: "2026-12-28T03:30:00Z", status: "cancelled" },
];
function find(
  overrides: Partial<AppointmentFilters>,
  role: "patient" | "operations_staff" = "operations_staff",
) {
  return filterPortalAppointments(
    appointments,
    { ...defaultAppointmentFilters, ...overrides },
    "Asia/Kolkata",
    role,
    now,
  ).map((a) => a.id);
}
describe("appointment search", () => {
  it("matches words case-insensitively, with exact record identities available for duplicate names", () => {
    expect(find({ query: "  aRjUn   elena " })).toEqual(["a", "d"]);
    expect(find({ query: "pt-789" })).toEqual(["c"]);
    expect(find({ query: "priya" })).toEqual(["b"]);
    expect(find({ query: "missing" })).toEqual([]);
  });
  it("combines practitioner, department, date and status", () => {
    expect(
      find({
        query: "test",
        practitionerId: "doctor-a",
        departmentId: "dept-a",
        dateFilter: "tomorrow",
        status: "scheduled",
      }),
    ).toEqual(["b"]);
    expect(find({ practitionerId: "doctor-a", departmentId: "dept-b" })).toEqual([]);
  });
  it("uses clinic-local dates and Monday–Sunday weeks", () => {
    expect(find({ dateFilter: "today" })).toEqual(["a"]);
    expect(find({ dateFilter: "tomorrow" })).toEqual(["b"]);
    expect(find({ dateFilter: "week" })).toEqual(["a", "b"]);
    expect(find({ dateFilter: "date", date: "2026-12-20" })).toEqual(["c"]);
    expect(find({ dateFilter: "upcoming" })).toEqual(["a", "b"]);
  });
  it("sorts chronologically without mutating the records", () => {
    expect(find({ sort: "earliest" })).toEqual(["c", "a", "b", "d"]);
    expect(find({ sort: "latest" })).toEqual(["d", "b", "a", "c"]);
    expect(appointments.map((a) => a.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("does not search patient names or record numbers in a patient workspace", () => {
    expect(find({ query: "arjun" }, "patient")).toEqual([]);
    expect(find({ query: "pt-123" }, "patient")).toEqual([]);
    expect(find({ query: "elena" }, "patient")).toEqual(["a", "b", "d"]);
  });
});
describe("bounded authorised records", () => {
  it("loads beyond the first API page, with a truthful count", async () => {
    const records = Array.from({ length: 1130 }, (_, i) => ({ id: i }));
    const fetchPage = vi.fn(async (from: number, to: number) => ({
      data: records.slice(from, to + 1),
      count: records.length,
      error: null,
    }));
    const result = await readPortalRecords(fetchPage);
    expect(result.rows).toEqual(records);
    expect(result.total).toBe(1130);
    expect(fetchPage.mock.calls).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
  });
  it("returns the actual count when reaching the snapshot cap", async () => {
    const records = Array.from({ length: 600 }, (_, i) => i);
    const result = await readPortalRecords(
      async (from, to) => ({
        data: records.slice(from, to + 1),
        count: records.length,
        error: null,
      }),
      510,
    );
    expect(result.rows).toHaveLength(510);
    expect(result.total).toBe(600);
  });
  it("does not silently treat incomplete results as complete", async () => {
    await expect(
      readPortalRecords(async () => ({ data: [], count: 100, error: null })),
    ).rejects.toThrow("records changed");
    await expect(
      readPortalRecords(async () => ({ data: [], count: null, error: null })),
    ).rejects.toThrow("could not be loaded");
  });
});
