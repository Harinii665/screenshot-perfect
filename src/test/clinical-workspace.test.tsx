import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  ClinicalDocumentation,
  PatientHealthRecords,
  ClinicalSummaries,
} from "@/components/sections/Clinical";
import { DemoStoreProvider } from "@/lib/demo-store";

vi.mock("@/components/layout/SectionLink", () => ({
  SectionLink: ({ children }: { children: ReactNode }) => <a href="#demo">{children}</a>,
}));
afterEach(cleanup);

it("keeps the draft between workspaces, shares only the published summary", () => {
  const view = render(
    <DemoStoreProvider>
      <ClinicalDocumentation />
    </DemoStoreProvider>,
  );
  fireEvent.change(screen.getByLabelText("Consultation"), { target: { value: "APT-30090" } });
  fireEvent.change(screen.getByLabelText("Clinician notes (not shared with patient)"), {
    target: { value: "Private fictional note" },
  });
  fireEvent.change(screen.getByLabelText("Patient-facing visit summary"), {
    target: { value: "Fictional discussion summary" },
  });
  expect(screen.getByRole("button", { name: "Publish visit summary" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  view.rerender(
    <DemoStoreProvider>
      <PatientHealthRecords />
    </DemoStoreProvider>,
  );
  expect(screen.queryByText("Fictional discussion summary")).not.toBeInTheDocument();
  view.rerender(
    <DemoStoreProvider>
      <ClinicalDocumentation />
    </DemoStoreProvider>,
  );
  fireEvent.change(screen.getByLabelText("Consultation"), { target: { value: "APT-30090" } });
  expect(screen.getByLabelText("Clinician notes (not shared with patient)")).toHaveValue(
    "Private fictional note",
  );
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Publish visit summary" }));
  view.rerender(
    <DemoStoreProvider>
      <PatientHealthRecords />
    </DemoStoreProvider>,
  );
  expect(screen.getByText("Fictional discussion summary")).toBeInTheDocument();
  expect(screen.queryByText("Private fictional note")).not.toBeInTheDocument();
});

it("switches between patient record facts without displaying stale summary", () => {
  render(
    <DemoStoreProvider>
      <ClinicalSummaries />
    </DemoStoreProvider>,
  );
  fireEvent.change(screen.getByLabelText("Patient"), { target: { value: "PT-20481" } });
  expect(screen.getByText("Penicillin")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Patient"), { target: { value: "PT-20483" } });
  expect(screen.getByText("Latex")).toBeInTheDocument();
  expect(screen.queryByText("Penicillin")).not.toBeInTheDocument();
});
