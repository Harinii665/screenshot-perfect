import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortalPasswordSettings } from "@/components/sections/PortalPasswordSettings";

const auth = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUser: vi.fn(),
  reauthenticate: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
const user = { id: "own-user", email: "demo@example.org" };
const newPassword = "Fictional-Password-42";
beforeEach(() => {
  auth.getUser.mockResolvedValue({ data: { user }, error: null });
  auth.updateUser.mockResolvedValue({ data: { user }, error: null });
  auth.reauthenticate.mockResolvedValue({ data: {}, error: null });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function mount() {
  render(<PortalPasswordSettings userId={user.id} email={user.email} />);
}
function fill(password = newPassword, confirmation = password) {
  fireEvent.change(screen.getByLabelText("New password", { exact: true }), {
    target: { value: password },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password", { exact: true }), {
    target: { value: confirmation },
  });
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Change password" }));

it("validates both passwords and keeps the password visibility toggle accessible", () => {
  mount();
  const button = screen.getByRole("button", { name: "Change password" });
  const field = screen.getByLabelText("New password", { exact: true });
  expect(field).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show new password" }));
  expect(field).toHaveAttribute("type", "text");
  fireEvent.click(screen.getByRole("button", { name: "Hide new password" }));
  expect(field).toHaveAttribute("type", "password");
  fill("too-short");
  expect(button).toBeDisabled();
  fill(newPassword, "different-password-42");
  expect(button).toBeDisabled();
  fill();
  expect(button).toBeEnabled();
  expect(auth.updateUser).not.toHaveBeenCalled();
});
it("updates only the authenticated account and clears both fields on success", async () => {
  mount();
  fill();
  submit();
  await screen.findByText(/Password updated successfully/);
  expect(auth.getUser).toHaveBeenCalledTimes(1);
  expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password: newPassword });
  expect(screen.getByLabelText("New password", { exact: true })).toHaveValue("");
  expect(screen.getByLabelText("Confirm new password", { exact: true })).toHaveValue("");
  expect(auth.reauthenticate).not.toHaveBeenCalled();
});
it("rejects a stale workspace for a different signed-in user", async () => {
  auth.getUser.mockResolvedValueOnce({ data: { user: { id: "wrong-user" } }, error: null });
  mount();
  fill();
  submit();
  await screen.findByRole("alert");
  expect(auth.updateUser).not.toHaveBeenCalled();
});
it("honours Supabase's additional identity verification requirement", async () => {
  auth.updateUser.mockResolvedValueOnce({
    data: { user: null },
    error: { code: "reauthentication_needed" },
  });
  mount();
  fill();
  submit();
  const send = await screen.findByRole("button", { name: "Send verification code" });
  expect(auth.reauthenticate).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Change password" })).toBeDisabled();
  fireEvent.click(send);
  const code = await screen.findByLabelText("Verification code");
  fireEvent.change(code, { target: { value: "123456" } });
  submit();
  await screen.findByText(/Password updated successfully/);
  expect(auth.reauthenticate).toHaveBeenCalledTimes(1);
  expect(auth.updateUser).toHaveBeenLastCalledWith({ password: newPassword, nonce: "123456" });
});
it("keeps failed changes separate from success without displaying raw server errors", async () => {
  auth.updateUser.mockResolvedValueOnce({
    data: { user: null },
    error: { code: "weak_password", message: "internal" },
  });
  mount();
  fill();
  submit();
  await screen.findByText(/Choose a stronger/);
  expect(screen.queryByText(/Password updated successfully/)).not.toBeInTheDocument();
  expect(screen.queryByText("internal")).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Change password" })).toBeEnabled(),
  );
});
