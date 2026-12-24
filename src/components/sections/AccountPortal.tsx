import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { supabase } from "@/integrations/supabase/client";
import { getPortal } from "@/lib/portal.functions";
import type { PortalData } from "@/lib/portal-types";
import { InvitationAcceptance } from "./PortalInvitations";
import { SignedInWorkspace } from "./SignedInWorkspace";
const field = "w-full rounded-md border bg-background p-2.5 text-sm";

// Subscribe before React mounts so recovery events emitted during startup are retained.
let recoveryUserId: string | null = null;
const recoveryRequestedAtStartup =
  typeof window !== "undefined" &&
  (new URLSearchParams(window.location.search).get("recovery") === "reset" ||
    new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery");

if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((event, next) => {
    if (event === "PASSWORD_RECOVERY") recoveryUserId = next?.user.id ?? null;
    else if (event === "SIGNED_OUT" || (next && next.user.id !== recoveryUserId)) {
      recoveryUserId = null;
    }
  });
}

export function AccountPortal() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [authError, setAuthError] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  useEffect(() => {
    const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
    if (invite && /^[a-f0-9]{64}$/.test(invite)) {
      sessionStorage.setItem("sevanya.join", invite);
      history.replaceState(history.state, "", location.pathname + location.search);
    }

    const url = new URL(window.location.href);
    const reset = url.searchParams.get("recovery") === "reset";
    if (reset || recoveryRequestedAtStartup || recoveryUserId) setRecovery(true);
    let active = true;
    let changed = false;
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      changed = true;
      if (active) {
        if (event === "PASSWORD_RECOVERY" || (next && next.user.id === recoveryUserId)) {
          setRecovery(true);
          setRecoveryVerified(Boolean(next));
        } else {
          setRecoveryVerified(false);
        }
        setSession(next);
      }
    });
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || changed) return;
        if (error) setAuthError("Unable to restore your session.");
        if (data.session && data.session.user.id === recoveryUserId) {
          setRecovery(true);
          setRecoveryVerified(true);
        }
        setSession(data.session);
      })
      .catch(() => {
        if (active && !changed) {
          setSession(null);
          setAuthError("Unable to restore your session.");
        }
      });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) setAuthError("Unable to sign out. Please retry.");
    else {
      setSession(null);
      setAuthError("");
    }
  }
  if (session && !recovery)
    return (
      <SignedIn key={session.user.id} session={session} signOut={signOut} authError={authError} />
    );
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Link to="/">
            <Logo />
          </Link>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/app/$workspace" params={{ workspace: "patient" }}>
                Explore public demo
              </Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">
        {authError && (
          <p role="alert" className="mb-4 text-sm text-destructive">
            {authError}
          </p>
        )}
        {session === undefined ? (
          <p role="status">Checking session…</p>
        ) : recovery ? (
          <ResetPassword
            session={recoveryVerified ? session : null}
            finish={async () => {
              const { error } = await supabase.auth.signOut({ scope: "local" });
              if (error) throw error;
              window.location.replace("/portal");
            }}
          />
        ) : (
          <SignIn />
        )}
      </main>
    </div>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  isNew = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isNew?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">
        {label}
        <input
          className={field}
          type={visible ? "text" : "password"}
          required
          minLength={isNew ? 12 : undefined}
          maxLength={128}
          autoComplete={isNew ? "new-password" : "current-password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="flex items-center gap-1 text-sm text-muted-foreground"
        aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        {visible ? "Hide" : "Show"} password
      </button>
    </div>
  );
}

function ResetPassword({
  session,
  finish,
}: {
  session: Session | null;
  finish: () => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!session || busy) return;
    if (!saved && (password.length < 12 || password !== confirm)) {
      setMessage("Use at least 12 characters and ensure passwords match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (!saved) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setMessage("Unable to reset password. Request a fresh link or try another password.");
          return;
        }
        setSaved(true);
        setPassword("");
        setConfirm("");
      }
      await finish();
    } catch {
      setMessage("Unable to complete recovery. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-md">
      <SectionCard title="Reset password">
        {!session ? (
          <div className="space-y-4">
            <p role="alert">This recovery link is invalid or expired. Request a new link.</p>
            <Button
              onClick={async () => {
                try {
                  await finish();
                } catch {
                  setMessage("Unable to sign out. Please retry.");
                }
              }}
            >
              Back to sign in
            </Button>
            {message && <p role="alert">{message}</p>}
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            {!saved && (
              <>
                <PasswordField label="New password" value={password} onChange={setPassword} isNew />
                <PasswordField
                  label="Confirm password"
                  value={confirm}
                  onChange={setConfirm}
                  isNew
                />
                <p className="text-sm text-muted-foreground">Use at least 12 characters.</p>
              </>
            )}
            {saved && <p role="status">Password updated. Continue to sign in.</p>}
            <Button className="w-full" type="submit" disabled={busy}>
              {busy ? "Please wait…" : saved ? "Continue" : "Reset password"}
            </Button>
            {message && (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            )}
          </form>
        )}
      </SectionCard>
    </div>
  );
}

function SignIn() {
  const [mode, setMode] = useState<"signin" | "register" | "forgot">("signin");
  const register = mode === "register";
  const forgot = mode === "forgot";
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(true);
  function changeMode(next: typeof mode) {
    setMode(next);
    setPassword("");
    setConfirm("");
    setMessage("");
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setMessageIsError(true);
    if (register && (password.length < 12 || password !== confirm)) {
      setMessage("Use at least 12 characters and ensure passwords match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin + "/portal?recovery=reset",
        });
        setMessageIsError(!!error);
        setMessage(
          error
            ? "Unable to request a reset link. Please try again later."
            : "If an eligible account exists, check your email for a reset link.",
        );
      } else if (register) {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: window.location.origin + "/portal",
          },
        });
        setMessageIsError(!!error);
        setMessage(
          error
            ? "Could not create account. Check your details or try again later."
            : "If registration is available, check your email for confirmation. You will need a hospital invitation to access records.",
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error)
          setMessage("Unable to sign in. Check your email, password and confirmation status.");
      }
    } catch {
      setMessageIsError(true);
      setMessage("Authentication is temporarily unavailable.");
    } finally {
      setBusy(false);
      setPassword("");
      setConfirm("");
    }
  }
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2 text-2xl font-semibold">
        {forgot ? "Forgot password" : register ? "Create account" : "Sign in to Sevanya"}
      </h1>
      <p className="mb-5 text-sm text-muted-foreground">
        Access your authorised fictional hospital workspace. Use test records only.
      </p>
      <SectionCard
        title={forgot ? "Request password reset" : register ? "Register" : "Account sign-in"}
      >
        <form className="space-y-4" onSubmit={submit}>
          {register && (
            <label className="block space-y-1 text-sm font-medium">
              Full name
              <input
                className={field}
                required
                maxLength={120}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label className="block space-y-1 text-sm font-medium">
            Email
            <input
              className={field}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {!forgot && (
            <PasswordField
              key={mode}
              label="Password"
              value={password}
              onChange={setPassword}
              isNew={register}
            />
          )}
          {register && (
            <>
              <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} isNew />
              <p className="text-sm text-muted-foreground">Use at least 12 characters.</p>
            </>
          )}
          {mode === "signin" && (
            <button
              type="button"
              className="text-sm underline"
              disabled={busy}
              onClick={() => changeMode("forgot")}
            >
              Forgot password?
            </button>
          )}
          <Button className="w-full" type="submit" disabled={busy}>
            {busy
              ? "Please wait…"
              : forgot
                ? "Send reset link"
                : register
                  ? "Create account"
                  : "Sign in"}
          </Button>
          <Button
            className="w-full"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => changeMode(mode === "signin" ? "register" : "signin")}
          >
            {mode === "signin" ? "Create account" : "Back to sign in"}
          </Button>
          {message && (
            <p
              role={messageIsError ? "alert" : "status"}
              className={
                "rounded-md border p-3 text-sm " +
                (messageIsError
                  ? "border-destructive/30 bg-destructive/5 text-destructive"
                  : "bg-muted/30 text-foreground")
              }
            >
              {message}
            </p>
          )}
        </form>
      </SectionCard>
    </div>
  );
}

function SignedIn({
  session,
  signOut,
  authError,
}: {
  session: Session;
  signOut: () => Promise<void>;
  authError: string;
}) {
  const [org, setOrg] = useState("");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PortalData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const refresh = () => {
    setResult(null);
    setBusy(true);
    setRevision((n) => n + 1);
  };
  useEffect(() => {
    let active = true;
    setResult(null);
    setBusy(true);
    setError("");
    void getPortal({ data: org ? { organizationId: org } : {} })
      .then((data) => {
        if (active) {
          setResult(data);
          setBusy(false);
        }
      })
      .catch(() => {
        if (active) {
          setError(
            "Unable to load your authorised workspace. Check the database connection and active membership.",
          );
          setBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [org, revision, session.access_token]);
  if (!busy && result?.workspace) {
    return (
      <SignedInWorkspace
        key={result.workspace.organization.id + result.workspace.role}
        data={result}
        workspace={result.workspace}
        onSync={setResult}
        refresh={refresh}
        switchOrganisation={(id) => {
          setResult(null);
          setBusy(true);
          setOrg(id);
        }}
        acceptRefresh={() => {
          setOrg("");
          refresh();
        }}
        signOut={signOut}
        authError={authError}
      />
    );
  }
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Link to="/">
            <Logo />
          </Link>
          <Button variant="outline" size="sm" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-5 px-5 py-8">
        {authError && (
          <p role="alert" className="text-sm text-destructive">
            {authError}
          </p>
        )}
        {busy && <p role="status">Loading authorised workspace…</p>}
        {error && (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button
              onClick={() => {
                setOrg("");
                refresh();
              }}
            >
              Retry
            </Button>
          </div>
        )}
        {!busy && result && (
          <>
            <h1 className="text-2xl font-semibold">Your account</h1>
            <p className="text-sm text-muted-foreground">
              {result.profile.name || result.profile.email}
            </p>
            <p className="rounded-lg border bg-muted/40 p-3 text-sm">
              You're signed in. Join a fictional hospital using your private invitation to access
              its workspace.
            </p>
            <InvitationAcceptance
              refresh={() => {
                setOrg("");
                refresh();
              }}
            />
            <Button variant="outline" onClick={refresh}>
              Refresh records
            </Button>
          </>
        )}
      </main>
    </div>
  );
}
