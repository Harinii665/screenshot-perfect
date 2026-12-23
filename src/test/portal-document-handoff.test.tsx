import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DemoDocuments } from "@/components/sections/DemoDocuments";
import { decodeHandoff, encodeHandoff, HANDOFF_NAME } from "@/lib/document-handoff";
import { MAX_DOCUMENT_BYTES, MAX_PAGE_TEXT } from "@/lib/document-review";
import { activePortalSection, signedInWorkspace } from "@/lib/portal-navigation";
import type { AppRole } from "@/lib/portal-types";

const mocks = vi.hoisted(() => ({
  extractDocument: vi.fn(),
  fictionalSample: vi.fn(),
  download: vi.fn(),
}));
vi.mock("@/lib/document-ocr.client", () => ({
  extractDocument: mocks.extractDocument,
  fictionalSample: mocks.fictionalSample,
}));
vi.mock("@/lib/document-handoff", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/document-handoff")>()),
  downloadLocalReview: mocks.download,
}));

const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2]);
const png = () => {
  const file = new File([bytes], "fictional.png", { type: "image/png" });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => bytes.buffer,
    configurable: true,
  });
  return file;
};
const reviewFile = (content: string) => {
  const file = new File([content], HANDOFF_NAME, { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => content });
  return file;
};
const payload = () => encodeHandoff("image/png", bytes, "Report", ["Patient reviewed text"]);
const agree = () =>
  fireEvent.click(screen.getByRole("checkbox", { name: /fictional documents only/ }));
const attest = () =>
  fireEvent.click(screen.getByRole("checkbox", { name: /I compared all pages/ }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fictionalSample.mockResolvedValue(png());
  mocks.extractDocument.mockResolvedValue([
    { preview: "data:image/png;base64,AAAA", text: "Fresh OCR text", method: "OCR" },
  ]);
});

describe("fictional review handoff", () => {
  it("round trips original bytes, type and corrected text without a patient identifier", () => {
    const json = payload();
    const decoded = decodeHandoff(json);
    expect(decoded.original.type).toBe("image/png");
    expect(decoded.original.size).toBe(bytes.length);
    expect(decoded.pages).toEqual(["Patient reviewed text"]);
    expect(decoded.kind).toBe("Report");
    expect(Object.keys(JSON.parse(json)).sort()).toEqual(
      ["format", "kind", "mediaType", "original", "reviewedPages"].sort(),
    );
  });
  it("rejects unsupported formats, remote URLs, spoofed originals and oversized or blank content", () => {
    const valid = JSON.parse(payload());
    for (const changes of [
      { format: "unknown" },
      { original: "https://example.org/report" },
      { original: btoa("not an image") },
      { mediaType: "image/svg+xml" },
      { kind: "unknown" },
      { reviewedPages: [] },
      { reviewedPages: [""] },
      { reviewedPages: Array(6).fill("page") },
      { reviewedPages: ["x".repeat(MAX_PAGE_TEXT + 1)] },
    ]) {
      expect(() => decodeHandoff(JSON.stringify({ ...valid, ...changes }))).toThrow();
    }
    expect(() =>
      encodeHandoff("image/png", new Uint8Array(MAX_DOCUMENT_BYTES + 1), "Report", ["page"]),
    ).toThrow();
    expect(() => decodeHandoff("not json")).toThrow();
  });
  it("exposes the correct local section only to patients and doctors", () => {
    for (const role of [
      "patient",
      "doctor",
      "operations_staff",
      "management",
      "administrator",
    ] as AppRole[]) {
      const workspace = signedInWorkspace(role, "Test", "Test");
      expect(activePortalSection(workspace, "medical-documents")).toBe(
        role === "patient" ? "medical-documents" : "",
      );
      expect(activePortalSection(workspace, "document-review")).toBe(
        role === "doctor" ? "document-review" : "",
      );
    }
  });
  it("exports only the reviewed version, reopens it in a separate clinician mount and requires a new review", async () => {
    const patient = render(<DemoDocuments mode="patient" />);
    expect(
      screen.queryByLabelText(/Import a fictional patient review file/),
    ).not.toBeInTheDocument();
    agree();
    fireEvent.click(screen.getByRole("button", { name: "Try sample report" }));
    const editor = await screen.findByLabelText(/Extracted text/);
    expect(screen.queryByRole("button", { name: /Download review file/ })).not.toBeInTheDocument();
    fireEvent.change(editor, { target: { value: "Patient corrected text" } });
    attest();
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed for this session" }));
    fireEvent.click(screen.getByRole("button", { name: "Download review file for clinician" }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(1));
    const [json, filename, mime] = mocks.download.mock.calls[0]!;
    expect(filename).toBe(HANDOFF_NAME);
    expect(mime).toBe("application/json");
    expect(decodeHandoff(json).pages).toEqual(["Patient corrected text"]);
    fireEvent.change(editor, { target: { value: "New unsaved edit" } });
    expect(screen.queryByRole("button", { name: /Download review file/ })).not.toBeInTheDocument();
    patient.unmount();

    render(<DemoDocuments mode="clinician" />);
    const input = screen.getByLabelText(/Import a fictional patient review file/);
    expect(input).toBeDisabled();
    agree();
    fireEvent.change(input, { target: { files: [reviewFile(json)] } });
    const imported = await screen.findByLabelText(/Patient-reviewed text/);
    expect(imported).toHaveValue("Patient corrected text");
    expect(screen.getByRole("img", { name: /Original document/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Complete clinician review locally" }),
    ).toBeDisabled();
    fireEvent.change(imported, { target: { value: "Clinician corrected fictional text" } });
    attest();
    fireEvent.click(screen.getByRole("button", { name: "Complete clinician review locally" }));
    expect(screen.getByText(/Nothing has been published or saved/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download locally reviewed text" }));
    expect(mocks.download).toHaveBeenLastCalledWith(
      expect.stringContaining("Clinician corrected fictional text"),
      "sevanya-fictional-clinician-review.txt",
      "text/plain",
    );
    fireEvent.change(imported, { target: { value: "Another correction" } });
    expect(
      screen.queryByRole("button", { name: "Download locally reviewed text" }),
    ).not.toBeInTheDocument();
  });
  it("rejects malformed or mismatched imported pages without allowing verification", async () => {
    render(<DemoDocuments mode="clinician" />);
    agree();
    const input = screen.getByLabelText(/Import a fictional patient review file/);
    fireEvent.change(input, { target: { files: [reviewFile("broken json")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not open this review file");
    expect(mocks.extractDocument).not.toHaveBeenCalled();
    const twoPages = encodeHandoff("image/png", bytes, "Report", ["page one", "page two"]);
    fireEvent.change(input, { target: { files: [reviewFile(twoPages)] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not open this review file");
    expect(
      screen.queryByRole("button", { name: "Complete clinician review locally" }),
    ).not.toBeInTheDocument();
  });
  it("discards a pending patient export when the reviewed text changes", async () => {
    let resolve!: (bytes: ArrayBuffer) => void;
    const file = png();
    Object.defineProperty(file, "arrayBuffer", {
      value: () =>
        new Promise<ArrayBuffer>((done) => {
          resolve = done;
        }),
    });
    mocks.fictionalSample.mockResolvedValue(file);
    render(<DemoDocuments mode="patient" />);
    agree();
    fireEvent.click(screen.getByRole("button", { name: "Try sample report" }));
    const editor = await screen.findByLabelText(/Extracted text/);
    attest();
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed for this session" }));
    fireEvent.click(screen.getByRole("button", { name: "Download review file for clinician" }));
    fireEvent.change(editor, { target: { value: "Change after export started" } });
    resolve(bytes.buffer);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /Download review file/ }),
      ).not.toBeInTheDocument(),
    );
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
