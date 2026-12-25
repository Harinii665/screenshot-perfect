import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { SignedInWorkspace } from "@/components/sections/SignedInWorkspace";
import { activePortalSection, signedInWorkspace } from "@/lib/portal-navigation";
import {
  ROLE_WORKSPACE,
  type AppRole,
  type PortalData,
  type PortalWorkspace,
} from "@/lib/portal-types";

vi.mock("@/lib/continuity.functions", () => ({
  careAction: vi.fn(async ({ data: { body } }: { data: { body: string } }) =>
    JSON.parse(body).op === "analytics7"
      ? JSON.stringify({
          statuses: { waiting: 1, checked_in: 2, completed: 2 },
          wait: null,
          measured: 0,
          seen: 2,
          returning: 0,
          plans: {},
          trend: [],
        })
      : "[]",
  ),
}));
let section = "";
vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({}),
  useSearch: () => ({ section }),
  Link: ({
    children,
    to,
    search,
    onClick,
    ...props
  }: {
    children: ReactNode;
    to: string;
    search?: { section?: string };
    onClick?: () => void;
  }) => (
    <a
      href={to + (search?.section ? "?section=" + search.section : "")}
      onClick={onClick}
      {...props}
    >
      {children}
    </a>
  ),
}));
const pollPortal = vi.hoisted(() => vi.fn());
const changeAdmin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal.functions", () => ({
  changePortalAdmin: changeAdmin,
  getPortal: pollPortal,
  getPortalPublishedVisitSummaries: vi.fn(async () => ({ ok: true, summaries: [] })),
  portalVisitAction: vi.fn(async () => ({ ok: true, rows: [] })),
  acceptInvitation: vi.fn(),
  createInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
}));
afterEach(() => {
  cleanup();
  section = "";
});

function example(role: AppRole): PortalWorkspace {
  return {
    role,
    organization: { id: "hospital-a", name: "Hospital A", isFictional: true },
    clinic: {
      name: "Fictional A",
      timezone: "Asia/Kolkata",
      opensAt: "09:00",
      closesAt: "17:00",
      workingDays: [1, 2, 3, 4, 5],
      languages: ["English"],
    },
    practitioners: [],
    patients: [],
    appointments: [],
    calls: [],
    callbacks: [],
    analytics: null,
    members: [
      {
        id: "member",
        name: "Authorised administrator",
        email: "admin@example.org",
        role: "administrator",
        isActive: true,
      },
    ],
    invitations: [],
    audit: [
      {
        id: "audit",
        createdAt: "2026-12-20T00:00:00Z",
        action: "administrator.provisioned",
        resource: "membership",
        actorRole: null,
      },
    ],
  };
}
function mount(
  role: AppRole,
  two = false,
  overrides: Partial<PortalWorkspace> = {},
  onSync?: (data: PortalData) => void,
) {
  const workspace = { ...example(role), ...overrides };
  const data: PortalData = {
    profile: { id: "user", email: "user@example.org", name: "Signed-in user" },
    memberships: [
      { organizationId: "hospital-a", name: "Hospital A", role },
      ...(two
        ? [{ organizationId: "hospital-b", name: "Hospital B", role: "doctor" as const }]
        : []),
    ],
    workspace,
  };
  const switchOrganisation = vi.fn();
  render(
    <SignedInWorkspace
      {...(onSync ? { onSync } : {})}
      data={data}
      workspace={workspace}
      refresh={vi.fn()}
      switchOrganisation={switchOrganisation}
      acceptRefresh={vi.fn()}
      signOut={vi.fn()}
      authError=""
    />,
  );
  return switchOrganisation;
}

it.each(Object.keys(ROLE_WORKSPACE) as AppRole[])(
  "creates only role-specific, connected navigation for %s",
  (role) => {
    const workspace = signedInWorkspace(role, "Actual user", "Actual organisation");
    expect(workspace.name).toBe(ROLE_WORKSPACE[role]);
    expect(workspace.persona.name).toBe("Actual user");
    expect(workspace.nav.every((n) => n.ready)).toBe(true);
    expect(activePortalSection(workspace, "unknown")).toBe("");
    if (role !== "administrator") expect(activePortalSection(workspace, "audit-logs")).toBe("");
    if (role !== "administrator") expect(activePortalSection(workspace, "users")).toBe("");
  },
);

it("shows operational navigation, no admin shortcuts and no demo persona", () => {
  mount("operations_staff");
  expect(screen.getAllByRole("link", { name: "Check-in" }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("link", { name: "Audit Logs" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Switch organisation")).not.toBeInTheDocument();
  expect(screen.queryByText("Jonas Reiter")).not.toBeInTheDocument();
});

it("falls back to the dashboard for a hand-edited forbidden section", () => {
  section = "audit-logs";
  mount("operations_staff");
  expect(screen.queryByText("administrator.provisioned")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Operations Workspace" })).toBeInTheDocument();
});

it("shows the administrator's actual audit events in its own section", () => {
  section = "audit-logs";
  mount("administrator");
  expect(screen.getByText("administrator.provisioned")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Audit Logs" })).toBeInTheDocument();
});

it("offers only listed organisations to authorised multi-hospital accounts", () => {
  const change = mount("administrator", true);
  const picker = screen.getByRole("combobox", { name: "Switch organisation" });
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.change(picker, { target: { value: "hospital-b" } });
  expect(change).toHaveBeenCalledWith("hospital-b");
});

it("keeps joining other organisations accessible from the account page", () => {
  section = "account";
  mount("operations_staff");
  expect(screen.getByRole("button", { name: "Accept invitation" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Change password" })).toBeDisabled();
  expect(screen.getByRole("link", { name: "Explore public demo separately" })).toHaveAttribute(
    "href",
    "/app/$workspace",
  );
});

it("opens the patient's local OCR workspace without a database refresh action", () => {
  section = "medical-documents";
  mount("patient");
  expect(screen.getByRole("heading", { name: "Medical Documents" })).toBeInTheDocument();
  expect(screen.getByText("Local fictional document workflow.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try sample report" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Refresh records" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/Import a fictional patient review file/)).not.toBeInTheDocument();
});

it("opens the doctor's local document review workspace with a local file import", () => {
  section = "document-review";
  mount("doctor");
  expect(screen.getByRole("heading", { name: "Document Review" })).toBeInTheDocument();
  expect(screen.getByLabelText(/Import a fictional patient review file/)).toBeDisabled();
});

it("does not expose local OCR through a hand-edited staff portal URL", () => {
  section = "medical-documents";
  mount("operations_staff");
  expect(screen.getByRole("heading", { name: "Operations Workspace" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Medical Documents" })).not.toBeInTheDocument();
});

it("filters administrator members by search, role and status", () => {
  section = "users";
  mount("administrator", false, {
    members: [
      {
        id: "1",
        name: "Doctor Active",
        email: "active@example.org",
        role: "doctor",
        isActive: true,
      },
      {
        id: "2",
        name: "Doctor Inactive",
        email: "inactive@example.org",
        role: "doctor",
        isActive: false,
      },
      {
        id: "3",
        name: "Patient Active",
        email: "patient@example.org",
        role: "patient",
        isActive: true,
      },
    ],
  });
  fireEvent.change(screen.getByLabelText("Member role"), { target: { value: "doctor" } });
  expect(screen.queryByText("Patient Active")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Member status"), { target: { value: "inactive" } });
  expect(screen.queryByText("Doctor Active")).not.toBeInTheDocument();
  expect(screen.getByText("Doctor Inactive")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Search members"), { target: { value: "not found" } });
  expect(screen.getByText("No matching members.")).toBeInTheDocument();
});

it("shows practitioner booking status and filters the loaded practitioner list", () => {
  section = "practitioners";
  mount("administrator", false, {
    practitioners: [
      {
        id: "1",
        name: "Dr. Active",
        specialty: "Cardiology",
        hasAccount: true,
        isActive: true,
        isBookable: true,
        durationMinutes: 30,
      },
      {
        id: "2",
        name: "Dr. Inactive",
        specialty: "Neurology",
        hasAccount: false,
        isActive: false,
        isBookable: false,
        durationMinutes: 45,
      },
    ],
  });
  fireEvent.change(screen.getByLabelText("Search practitioners"), {
    target: { value: "neurology" },
  });
  expect(screen.queryByText("Dr. Active")).not.toBeInTheDocument();
  expect(screen.getByText("Dr. Inactive")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Practitioner status"), { target: { value: "bookable" } });
  expect(screen.getByText("No matching practitioners.")).toBeInTheDocument();
});

it("shows active visits before future appointments and omits past bookings on the dashboard", () => {
  const visit = {
    patientName: "Test",
    practitionerName: "Fictional",
    location: "Room",
    status: "scheduled",
  };
  mount("patient", false, {
    appointments: [
      { ...visit, id: "later", startsAt: "2099-01-02T10:00:00Z", type: "Later visit" },
      { ...visit, id: "earlier", startsAt: "2099-01-01T10:00:00Z", type: "Earlier visit" },
      { ...visit, id: "past", startsAt: "2020-01-01T10:00:00Z", type: "Expired visit" },
      {
        ...visit,
        id: "active",
        startsAt: "2026-01-01T10:00:00Z",
        type: "Active visit",
        status: "waiting",
      },
    ],
  });
  expect(screen.getAllByText(/^(Earlier|Later|Active) visit$/).map((n) => n.textContent)).toEqual([
    "Active visit",
    "Earlier visit",
    "Later visit",
  ]);
  expect(screen.queryByText("Expired visit")).toBeNull();
});
it("reports recorded flow without displaying a synthetic wait duration", async () => {
  section = "patient-flow-analytics";
  mount("management", false, {
    analytics: {
      appointmentsTotal: 5,
      appointmentsByStatus: { waiting: 1, checked_in: 2, completed: 2 },
      noShowRatePercent: 0,
      averageWaitMinutes: 0,
      registeredPatients: 5,
      activePractitioners: 1,
      callsTotal: 0,
      callsByOutcome: {},
      openCallbacks: 0,
    },
  });
  expect(await screen.findByText("Waiting or checked in")).toBeInTheDocument();
  expect(screen.getByText("3")).toBeInTheDocument();
  expect(screen.queryByText("0 min")).toBeNull();
  expect(screen.getByText("No measured visits")).toBeInTheDocument();
  expect(screen.queryByText("Appointment statuses")).toBeNull();
});

it("requires confirmation and shows unconfirmed scheduling writes as errors", async () => {
  section = "scheduling-policies";
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    const clinic = { ...example("administrator").clinic!, version: "2026-12-23T00:00:00+00:00" };
    mount("administrator", false, {
      organization: {
        id: "10000000-0000-4000-8000-000000000001",
        name: "Hospital A",
        isFictional: true,
      },
      clinic,
    });
    fireEvent.click(screen.getByText("Edit clinic hours and working days"));
    fireEvent.change(screen.getByLabelText("Opens"), { target: { value: "18:00" } });
    expect(screen.getByRole("alert")).toHaveTextContent("before closing");
    fireEvent.change(screen.getByLabelText("Opens"), { target: { value: "10:00" } });
    const save = screen.getByRole("button", { name: "Review and save" });
    fireEvent.click(save);
    expect(changeAdmin).not.toHaveBeenCalled();
    changeAdmin.mockResolvedValueOnce({ ok: false, error: "Fictional stale settings" });
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("Fictional stale settings");
    expect(changeAdmin).toHaveBeenCalledOnce();
  } finally {
    confirm.mockRestore();
  }
});
it("hides expired bookings but keeps active consultations in Visit Status", async () => {
  section = "visit-status";
  const base = {
    startsAt: "2021-01-01T00:00:00Z",
    patientName: "Example",
    practitionerName: "Doctor",
    location: "Clinic",
  };
  mount("patient", false, {
    appointments: [
      { ...base, id: "old", status: "scheduled", type: "Expired booking" },
      { ...base, id: "live", status: "in_consultation", type: "Active booking" },
      {
        ...base,
        id: "next",
        status: "confirmed",
        type: "Next booking",
        startsAt: "2099-01-01T00:00:00Z",
      },
    ],
  });
  expect(screen.queryByText("Expired booking")).toBeNull();
  expect(screen.getByText("Active booking")).toBeTruthy();
  expect(screen.getByText("Next booking")).toBeTruthy();
  await act(async () => {});
});
it.each([
  ["queue-centre", "operations_staff"],
  ["visit-history", "patient"],
  ["consultations", "doctor"],
] as const)("polls visible %s without overlapping and stops on unmount", async (page, role) => {
  vi.useFakeTimers();
  try {
    section = page;
    const fn = vi.fn();
    const next = { profile: { id: "user" }, workspace: example(role) };
    let finish!: (value: unknown) => void;
    pollPortal.mockReset().mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    mount(role, false, {}, fn);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31000);
    });
    expect(pollPortal).toHaveBeenCalledTimes(1);
    await act(async () => finish(next));
    expect(fn).toHaveBeenCalledWith(next);
    cleanup();
    await vi.advanceTimersByTimeAsync(16000);
    expect(pollPortal).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
it("pauses hidden visit polling and ignores a late response after leaving", async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  try {
    section = "visit-status";
    const fn = vi.fn();
    let finish!: (value: unknown) => void;
    pollPortal.mockReset().mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    mount("patient", false, {}, fn);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(pollPortal).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pollPortal).toHaveBeenCalledTimes(1);
    cleanup();
    await act(async () => finish({ profile: { id: "user" }, workspace: example("patient") }));
    expect(fn).not.toHaveBeenCalled();
  } finally {
    hidden.mockRestore();
    vi.useRealTimers();
  }
});
