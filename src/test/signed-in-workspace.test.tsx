import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
vi.mock("@/lib/portal.functions", () => ({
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
function mount(role: AppRole, two = false, overrides: Partial<PortalWorkspace> = {}) {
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
