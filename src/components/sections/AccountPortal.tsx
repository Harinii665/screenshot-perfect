import { useEffect, useState, type FormEvent } from "react";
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

export function AccountPortal() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [authError, setAuthError] = useState("");
  useEffect(() => {
    let active = true;
    let changed = false;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      changed = true;
      if (active) setSession(next);
    });
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || changed) return;
        if (error) setAuthError("Unable to restore your session.");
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
  if (session)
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
        {session === undefined ? <p role="status">Checking session…</p> : <SignIn />}
      </main>
    </div>
  );
}

function SignIn() {
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (register) {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: window.location.origin + "/portal",
          },
        });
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
      setMessage("Authentication is temporarily unavailable.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2 text-2xl font-semibold">
        {register ? "Create account" : "Sign in to Sevanya"}
      </h1>
      <p className="mb-5 text-sm text-muted-foreground">
        Access your authorised fictional hospital workspace. Use test records only.
      </p>
      <SectionCard title={register ? "Register" : "Account sign-in"}>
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
          <label className="block space-y-1 text-sm font-medium">
            Password
            <input
              className={field}
              type="password"
              required
              minLength={register ? 12 : undefined}
              maxLength={128}
              autoComplete={register ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button className="w-full" type="submit" disabled={busy}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </Button>
          <Button
            className="w-full"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setRegister(!register);
              setPassword("");
              setMessage("");
            }}
          >
            {register ? "Back to sign in" : "Create account"}
          </Button>
          {message && (
            <p role="status" className="text-sm text-muted-foreground">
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
