import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DemoDocuments } from "@/components/sections/DemoDocuments";
import {
  documentFileError,
  MAX_DOCUMENT_BYTES,
  validDocumentSignature,
} from "@/lib/document-review";

const mocks = vi.hoisted(() => ({
  extractDocument: vi.fn(),
  fictionalSample: vi.fn(),
}));
vi.mock("@/lib/document-ocr.client", () => mocks);

describe("local fictional document review", () => {
  it("bounds file size and checks magic signatures", () => {
    expect(documentFileError({ name: "x.png", size: 12, type: "image/png" })).toBeNull();
    expect(
      documentFileError({ name: "x.pdf", size: MAX_DOCUMENT_BYTES + 1, type: "application/pdf" }),
    ).toBeTruthy();
    expect(documentFileError({ name: "x.svg", size: 12, type: "image/svg+xml" })).toBeTruthy();
    expect(validDocumentSignature("application/pdf", new Uint8Array([37, 80, 68, 70, 45]))).toBe(
      true,
    );
    expect(validDocumentSignature("image/png", new Uint8Array([37, 80, 68, 70, 45]))).toBe(false);
  });

  it("requires fictional consent and human review, revokes review when text changes", async () => {
    const file = new File(["sample"], "sample.png", { type: "image/png" });
    mocks.fictionalSample.mockResolvedValue(file);
    mocks.extractDocument.mockResolvedValue([
      { preview: "data:image/png;base64,AAAA", text: "Fictional report 128", method: "OCR" },
      { preview: "data:image/png;base64,AAAA", text: "Page two", method: "OCR" },
    ]);
    render(<DemoDocuments />);
    expect(screen.getByRole("button", { name: "Try sample report" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /fictional documents only/ }));
    fireEvent.click(screen.getByRole("button", { name: "Try sample report" }));
    expect(await screen.findByLabelText(/Extracted text/)).toHaveValue("Fictional report 128");
    expect(screen.getByRole("button", { name: "Mark reviewed for this session" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Extracted text/), {
      target: { value: "Fictional report 12.8" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByLabelText(/Extracted text/)).toHaveValue("Page two");
    fireEvent.click(screen.getByRole("checkbox", { name: /I compared all pages/ }));
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed for this session" }));
    expect(screen.getByText(/Review complete locally/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Extracted text/), {
      target: { value: "Corrected second page" },
    });
    expect(screen.getByRole("button", { name: "Mark reviewed for this session" })).toBeDisabled();
    expect(screen.queryByText(/Review complete locally/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear document" }));
    expect(screen.queryByLabelText(/Extracted text/)).not.toBeInTheDocument();
  });

  it("ignores a delayed extraction after clear", async () => {
    mocks.fictionalSample.mockResolvedValue(
      new File(["sample"], "sample.png", { type: "image/png" }),
    );
    let finish!: (value: unknown) => void;
    mocks.extractDocument.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(<DemoDocuments />);
    fireEvent.click(screen.getByRole("checkbox", { name: /fictional documents only/ }));
    fireEvent.click(screen.getByRole("button", { name: "Try sample report" }));
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    fireEvent.click(screen.getByRole("button", { name: "Clear document" }));
    finish([{ preview: "data:image/png;base64,AAAA", text: "late data", method: "OCR" }]);
    await waitFor(() => expect(screen.queryByLabelText(/Extracted text/)).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Try sample report" })).toBeEnabled();
  });
});

it("enables the visible file picker after consent and keeps selection on cancel", () => {
  render(<DemoDocuments mode="patient" />);
  const button = screen.getByRole("button", { name: "Choose File" });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /fictional documents only/ }));
  const input = screen.getByLabelText("Choose fictional file");
  const open = vi.spyOn(input, "click");
  fireEvent.click(button);
  expect(open).toHaveBeenCalledOnce();
  fireEvent.change(input, {
    target: { files: [new File(["test"], "fictional.pdf", { type: "application/pdf" })] },
  });
  fireEvent.change(input, { target: { files: [] } });
  expect(screen.getByText("fictional.pdf")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Extract text" })).toBeEnabled();
});
