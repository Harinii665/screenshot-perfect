import { useId, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/shared/SectionCard";
import { supabase } from "@/integrations/supabase/client";

function PasswordField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          className="h-10 pr-12"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 -translate-y-1/2"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}

export function PortalPasswordSettings({ userId, email }: { userId: string; email: string }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState<"change" | "code" | null>(null);
  const pending = useRef(false);
  const [requiresCode, setRequiresCode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const codeId = useId();
  const mismatch = confirmation.length > 0 && password !== confirmation;
  const valid = password.length >= 12 && password.length <= 128 && password === confirmation;

  async function checkIdentity() {
    const { data, error } = await supabase.auth.getUser();
    // A stale workspace must never submit a change for a different signed-in identity.
    return !error && data.user?.id === userId;
  }

  async function sendCode() {
    if (pending.current || !requiresCode) return;
    pending.current = true;
    setBusy("code");
    setError("");
    setMessage("");
    try {
      if (!(await checkIdentity())) {
        setError("Your session changed or expired. Refresh and sign in to the correct account.");
        return;
      }
      const { error } = await supabase.auth.reauthenticate();
      if (error) {
        setError("Unable to send a verification code. Wait a minute and try again.");
        return;
      }
      setCodeSent(true);
      setCode("");
      setMessage("Check your confirmed email or phone for the verification code.");
    } catch {
      setError("Authentication is temporarily unavailable. Try again later.");
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !valid || (requiresCode && (!codeSent || !code.trim()))) return;
    pending.current = true;
    setBusy("change");
    setError("");
    setMessage("");
    try {
      if (!(await checkIdentity())) {
        setError("Your session changed or expired. Refresh and sign in to the correct account.");
        return;
      }
      const { data, error } = await supabase.auth.updateUser({
        password,
        ...(requiresCode ? { nonce: code.trim() } : {}),
      });
      if (error) {
        switch (error.code) {
          case "reauthentication_needed":
          case "reauthentication_not_valid":
            setRequiresCode(true);
            setCodeSent(false);
            setCode("");
            setError(
              "Confirm your identity with a new verification code before changing your password.",
            );
            break;
          case "same_password":
            setError("Choose a password different from your current password.");
            break;
          case "weak_password":
            setError("Choose a stronger, unique password that meets the account security policy.");
            break;
          default:
            setError("Password could not be changed. Check your session or try again later.");
        }
        return;
      }
      if (data.user?.id !== userId) {
        setError("Unable to confirm the updated account. Refresh and verify your sign-in.");
        return;
      }
      setPassword("");
      setConfirmation("");
      setCode("");
      setCodeSent(false);
      setRequiresCode(false);
      setMessage(
        "Password updated successfully. Save your new password securely. Use it the next time you sign in.",
      );
    } catch {
      setError(
        "Password change could not be confirmed. Try signing in with the new password in a separate browser before retrying.",
      );
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return (
    <SectionCard
      title="Change password"
      description="Update your own Sevanya sign-in password. Your hospital roles and records stay unchanged."
    >
      <form className="space-y-4" onSubmit={changePassword}>
        <p className="text-sm text-muted-foreground">
          Account: <span className="font-medium text-foreground break-all">{email}</span>
        </p>
        <PasswordField
          label="New password"
          value={password}
          onChange={setPassword}
          disabled={busy !== null}
        />
        <PasswordField
          label="Confirm new password"
          value={confirmation}
          onChange={setConfirmation}
          disabled={busy !== null}
        />
        <p className="text-xs text-muted-foreground">
          Use 12–128 characters and a unique password for each account.
        </p>
        {mismatch && <p className="text-sm text-destructive">Passwords do not match.</p>}
        {requiresCode && (
          <div className="space-y-3 rounded-md border p-3">
            <p className="text-sm font-medium">Additional identity verification required</p>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void sendCode()}
            >
              {busy === "code"
                ? "Sending…"
                : codeSent
                  ? "Resend verification code"
                  : "Send verification code"}
            </Button>
            {codeSent && (
              <div className="space-y-1.5">
                <label htmlFor={codeId} className="text-sm font-medium">
                  Verification code
                </label>
                <Input
                  id={codeId}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  maxLength={32}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={busy !== null}
                />
              </div>
            )}
          </div>
        )}
        <Button
          type="submit"
          disabled={busy !== null || !valid || (requiresCode && (!codeSent || !code.trim()))}
        >
          {busy === "change" ? "Updating…" : "Change password"}
        </Button>
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </SectionCard>
  );
}
