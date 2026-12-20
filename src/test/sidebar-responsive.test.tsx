import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Sidebar, SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

const originalMatchMedia = window.matchMedia;
const originalInnerWidth = window.innerWidth;
let mobile = false;
let listener: (() => void) | undefined;

function viewport(narrow: boolean, innerWidth = 1440) {
  mobile = narrow;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: innerWidth });
  window.matchMedia = vi.fn((query: string) => ({
    get matches() {
      return query === "(width < 48rem)" && mobile;
    },
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_type: string, fn: () => void) => {
      listener = fn;
    },
    removeEventListener: () => {
      listener = undefined;
    },
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
}

function mount() {
  return render(
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <nav aria-label="Test navigation">Appointments</nav>
      </Sidebar>
      <SidebarInset>
        <SidebarTrigger aria-label="Toggle navigation" />
        <main>Content</main>
      </SidebarInset>
    </SidebarProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.matchMedia = originalMatchMedia;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: originalInnerWidth });
  listener = undefined;
});

it("keeps desktop navigation expanded when the shared CSS breakpoint says desktop, even with a stale innerWidth", () => {
  viewport(false, 750);
  mount();
  expect(screen.getByRole("navigation")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Toggle navigation" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "Toggle navigation" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Toggle navigation" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

it("opens the overlay only at the matching mobile breakpoint and resets it when resized to desktop", async () => {
  viewport(true);
  mount();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Toggle navigation" }));
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  act(() => {
    mobile = false;
    listener?.();
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("navigation")).toBeInTheDocument();
  // If the browser emits a resize without a matchMedia change, still recover.
  act(() => {
    mobile = true;
    window.dispatchEvent(new Event("resize"));
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Toggle navigation" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
