import type { AnchorHTMLAttributes, ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  parsePublicInfo,
  publicInfoPages,
  SevanyaLanding,
} from "@/components/sections/SevanyaLanding";
import { WORKSPACES } from "@/lib/workspaces";
import { getPatient, initialAppointments, PERSONA_PATIENT_ID } from "@/data/mock";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string;
    params?: { workspace: string };
    children?: ReactNode;
  }) => (
    <a href={to.replace("$workspace", params?.workspace ?? "")} {...props}>
      {children}
    </a>
  ),
}));

describe("Sevanya public website", () => {
  it("identifies the platform and separates public demo and private sign-in", () => {
    render(<SevanyaLanding />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Connecting care.Simplifying journeys.",
    );
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/portal");
    expect(header.getByRole("link", { name: "Explore Demo" })).toHaveAttribute(
      "href",
      "/app/patient",
    );
    expect(screen.getByText(/Private test workspaces require a linked invitation/)).toBeVisible();
  });

  it("links every public workspace using existing route IDs", () => {
    render(<SevanyaLanding />);
    for (const workspace of WORKSPACES) {
      expect(screen.getByRole("link", { name: new RegExp(workspace.name) })).toHaveAttribute(
        "href",
        "/app/" + workspace.id,
      );
    }
  });

  it("has real navigation targets, a skip link and one main landmark", () => {
    const { container } = render(<SevanyaLanding />);
    for (const link of within(screen.getByRole("navigation")).getAllByRole("link")) {
      const href = link.getAttribute("href");
      if (href?.startsWith("#")) {
        expect(container.querySelector(href)).not.toBeNull();
      }
    }
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute(
      "href",
      "#main-content",
    );
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("uses the existing fictional public patient data in the preview", () => {
    render(<SevanyaLanding />);
    const patient = getPatient(PERSONA_PATIENT_ID)!;
    expect(screen.getByText("Good morning, " + patient.name.split(" ")[0])).toBeVisible();
    expect(screen.getByText("Preview using fictional public demo records")).toBeVisible();
    expect(initialAppointments.filter((a) => a.patientId === patient.id).length).toBeGreaterThan(0);
    expect(screen.queryByText(PERSONA_PATIENT_ID)).not.toBeInTheDocument();
  });

  it("opens an FAQ using native disclosure controls", () => {
    render(<SevanyaLanding />);
    const question = screen.getByText("Can the voice receptionist receive real telephone calls?");
    const detail = question.closest("details")!;
    expect(detail).not.toHaveAttribute("open");
    fireEvent.click(question);
    expect(detail).toHaveAttribute("open");
    expect(
      within(detail).getByText(/Real telephone integration is planned, not connected/),
    ).toBeVisible();
  });

  it("has a working footer information destination for every page", () => {
    render(<SevanyaLanding />);
    const footer = within(screen.getByRole("contentinfo"));
    for (const page of publicInfoPages) {
      expect(
        footer.getAllByRole("link").some((link) => link.getAttribute("href") === "/?info=" + page),
      ).toBe(true);
    }
    expect(footer.getByText("Harini Gowd")).toBeVisible();
  });

  it.each([
    ["about", "About Sevanya"],
    ["privacy", "Privacy information for the demo"],
    ["terms", "Demo terms of use"],
    ["contact", "Contact & support"],
  ] as const)("renders the %s information page with navigation back", (info, heading) => {
    render(<SevanyaLanding info={info} />);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /View project repository/ })).toHaveAttribute(
      "href",
      "https://github.com/Harinii665/screenshot-perfect",
    );
    expect(
      within(screen.getByRole("navigation")).getByRole("link", { name: "FAQ" }),
    ).toHaveAttribute("href", "/#faq");
  });

  it("presents the approved vision and mission on the About page", () => {
    render(<SevanyaLanding info="about" />);
    expect(screen.getByRole("heading", { level: 2, name: "Our Vision" })).toBeVisible();
    expect(
      screen.getByText(
        /coordinate care seamlessly, from the first interaction to ongoing follow-up/,
      ),
    ).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Our Mission" })).toBeVisible();
    expect(
      screen.getByText(/complementing existing healthcare systems and preserving human oversight/),
    ).toBeVisible();
  });

  it("only accepts the four allowlisted information pages", () => {
    for (const info of publicInfoPages) expect(parsePublicInfo(info)).toBe(info);
    for (const invalid of ["unknown", "../portal", ["about"], null, undefined, 42])
      expect(parsePublicInfo(invalid)).toBeUndefined();
  });
});
