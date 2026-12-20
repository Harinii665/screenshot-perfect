import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import {
  acceptInvitation,
  createInvitation,
  getPortal,
  revokeInvitation,
} from "@/lib/portal.functions";
import {
  ROLE_WORKSPACE,
  type AppRole,
  type PortalData,
  type PortalWorkspace,
} from "@/lib/portal-types";
const field = "w-full rounded-md border bg-background p-2.5 text-sm";
const date = (value: string) =>
  new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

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
            {session && (
              <Button variant="outline" size="sm" onClick={signOut}>
                Sign out
              </Button>
            )}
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
        ) : session ? (
          <SignedIn key={session.user.id} session={session} />
        ) : (
          <SignIn />
        )}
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
        {register ? "Create invited account" : "Sign in to Sevanya"}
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
            {register ? "Back to sign in" : "Create invited account"}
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
function SignedIn({ session }: { session: Session }) {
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
  return (
    <>
      {busy && <p role="status">Loading authorised workspace…</p>}
      {error && (
        <div className="space-y-3">
          <p role="alert" className="text-destructive text-sm">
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
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold">
                {result.workspace ? ROLE_WORKSPACE[result.workspace.role] : "Your account"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {result.profile.name || result.profile.email}{" "}
                {result.workspace && "· " + result.workspace.organization.name}
              </p>
            </div>
            {result.memberships.length > 1 && (
              <label className="space-y-1 text-sm font-medium">
                Organisation
                <select
                  className={field}
                  value={result.workspace?.organization.id ?? ""}
                  onChange={(e) => {
                    setResult(null);
                    setBusy(true);
                    setOrg(e.target.value);
                  }}
                >
                  {result.memberships.map((m) => (
                    <option key={m.organizationId} value={m.organizationId}>
                      {m.name} · {ROLE_WORKSPACE[m.role]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button variant="outline" onClick={refresh}>
              Refresh records
            </Button>
          </div>
          <p className="mb-5 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
            Signed-in database workspace · fictional records only. Public demo workflows remain
            separate and are not stored here yet.
          </p>
          {result.workspace && (
            <WorkspaceContents
              key={result.workspace.organization.id + result.workspace.role}
              workspace={result.workspace}
              refresh={refresh}
            />
          )}
          <div className="mt-5">
            <InvitationAcceptance
              refresh={() => {
                setOrg("");
                refresh();
              }}
            />
          </div>
        </>
      )}
    </>
  );
}
function InvitationAcceptance({ refresh }: { refresh: () => void }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <SectionCard
      title="Join an organisation"
      description="Use the private invitation code issued to your confirmed email address."
    >
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            const r = await acceptInvitation({ data: { token: token.trim() } });
            if (r.ok) {
              setToken("");
              refresh();
            } else setMessage(r.error);
          } catch {
            setMessage("Invitation could not be accepted.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          aria-label="Invitation code"
          className={field + " max-w-md"}
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          maxLength={64}
          required
        />
        <Button disabled={busy || !/^[a-f0-9]{64}$/.test(token.trim())}>Accept invitation</Button>
      </form>
      {message && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {message}
        </p>
      )}
    </SectionCard>
  );
}
function WorkspaceContents({
  workspace: w,
  refresh,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Organisation" description={w.organization.name}>
        <div className="space-y-2 text-sm">
          <p>
            Access: <StatusBadge status={ROLE_WORKSPACE[w.role]} tone="info" />
          </p>
          {w.clinic && (
            <>
              <p>{w.clinic.name}</p>
              <p className="text-muted-foreground">
                {w.clinic.opensAt}–{w.clinic.closesAt} · {w.clinic.timezone}
              </p>
            </>
          )}
        </div>
      </SectionCard>
      <SectionCard title="Practitioners">
        <ul className="divide-y text-sm">
          {w.practitioners.map((p) => (
            <li key={p.id} className="py-2">
              {p.name} <span className="text-muted-foreground">· {p.specialty}</span>
            </li>
          ))}
        </ul>
        {!w.practitioners.length && (
          <p className="text-sm text-muted-foreground">No practitioners available.</p>
        )}
      </SectionCard>
      {w.role !== "management" && (
        <>
          <SectionCard title={w.role === "patient" ? "Your patient record" : "Patient directory"}>
            <ul className="divide-y text-sm">
              {w.patients.map((p) => (
                <li key={p.id} className="py-2">
                  {p.name} <span className="text-muted-foreground">· {p.recordNumber}</span>
                </li>
              ))}
            </ul>
            {!w.patients.length && (
              <p className="text-sm text-muted-foreground">No linked patient records.</p>
            )}
          </SectionCard>
          <SectionCard title="Appointments">
            <ul className="divide-y text-sm">
              {w.appointments.map((a) => (
                <li key={a.id} className="py-3">
                  <div className="flex justify-between gap-2">
                    <strong>{a.type}</strong>
                    <StatusBadge status={a.status.replaceAll("_", " ")} />
                  </div>
                  <p className="text-muted-foreground">
                    {a.patientName} · {a.practitionerName}
                  </p>
                  <p className="text-muted-foreground">
                    {date(a.startsAt)} · {a.location}
                  </p>
                </li>
              ))}
            </ul>
            {!w.appointments.length && (
              <p className="text-sm text-muted-foreground">No authorised appointments.</p>
            )}
          </SectionCard>
        </>
      )}
      {w.analytics && (
        <SectionCard title="Operational overview">
          <div className="grid grid-cols-2 gap-3">
            {[
              ["Appointments", w.analytics.appointmentsTotal],
              ["Registered patients", w.analytics.registeredPatients],
              ["Active practitioners", w.analytics.activePractitioners],
              ["Open callbacks", w.analytics.openCallbacks],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <strong className="text-xl">{value}</strong>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
      {(w.role === "administrator" || w.role === "operations_staff") && (
        <>
          <SectionCard title="Callback requests">
            <ul className="divide-y text-sm">
              {w.callbacks.map((c) => (
                <li key={c.id} className="py-2">
                  {c.callerName} · {c.status}
                </li>
              ))}
            </ul>
            {!w.callbacks.length && (
              <p className="text-sm text-muted-foreground">No callback requests.</p>
            )}
          </SectionCard>
          <InvitePanel workspace={w} refresh={refresh} />
        </>
      )}
      {w.role === "administrator" && (
        <>
          <SectionCard title="Organisation members">
            <ul className="divide-y text-sm">
              {w.members.map((m) => (
                <li key={m.id} className="py-2">
                  {m.name || m.email} · {ROLE_WORKSPACE[m.role]} ·{" "}
                  {m.isActive ? "Active" : "Inactive"}
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="Audit trail">
            <ul className="divide-y text-sm">
              {w.audit.map((a) => (
                <li key={a.id} className="py-2">
                  {a.action}
                  <p className="text-xs text-muted-foreground">
                    {date(a.createdAt)} · {a.resource}
                  </p>
                </li>
              ))}
            </ul>
          </SectionCard>
        </>
      )}
    </div>
  );
}
function InvitePanel({
  workspace: w,
  refresh,
}: {
  workspace: PortalWorkspace;
  refresh: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("patient");
  const [record, setRecord] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const choices = role === "patient" ? w.patients : role === "doctor" ? w.practitioners : [];
  const needsRecord = role === "patient" || role === "doctor";
  return (
    <SectionCard
      title="Organisation invitations"
      description="Create an invitation for an existing fictional patient record or member of staff."
      contentClassName="space-y-3"
    >
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setToken("");
          setMessage("");
          try {
            const r = await createInvitation({
              data: {
                organizationId: w.organization.id,
                email: email.trim(),
                role,
                ...(needsRecord ? { recordId: record } : {}),
              },
            });
            if (r.ok) {
              setToken(r.token);
              setMessage(
                "Invitation created. Share the code privately with the intended recipient.",
              );
            } else setMessage(r.error);
          } catch {
            setMessage("Invitation could not be created.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block space-y-1 text-sm">
          Email
          <input
            className={field}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="block space-y-1 text-sm">
          Role
          <select
            className={field}
            value={role}
            onChange={(e) => {
              setRole(e.target.value as AppRole);
              setRecord("");
              setToken("");
            }}
          >
            {(Object.keys(ROLE_WORKSPACE) as AppRole[])
              .filter((r) => w.role === "administrator" || r === "patient")
              .map((r) => (
                <option key={r} value={r}>
                  {ROLE_WORKSPACE[r]}
                </option>
              ))}
          </select>
        </label>
        {needsRecord && (
          <label className="block space-y-1 text-sm">
            Link record
            <select
              className={field}
              value={record}
              onChange={(e) => setRecord(e.target.value)}
              required
            >
              <option value="">Choose unlinked record</option>
              {choices
                .filter((p) => !p.hasAccount)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <Button disabled={busy || !email.trim() || (needsRecord && !record)}>
          Create invitation
        </Button>
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
        {token && (
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-xs">Private invitation code (shown once)</p>
            <code className="break-all text-sm">{token}</code>
            <Button
              type="button"
              variant="outline"
              className="mt-2"
              onClick={() => {
                void navigator.clipboard
                  .writeText(token)
                  .catch(() => setMessage("Select and copy the code manually."));
              }}
            >
              Copy code
            </Button>
          </div>
        )}
      </form>
      {w.invitations.map((i) => (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
          key={i.id}
        >
          <div>
            {i.email}
            <p className="text-xs text-muted-foreground">
              {i.role} · {i.state}
            </p>
          </div>
          {i.state === "Pending" && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await revokeInvitation({ data: { invitationId: i.id } });
                  if (r.ok) refresh();
                  else setMessage(r.error);
                } catch {
                  setMessage("Unable to revoke invitation.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Revoke
            </Button>
          )}
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={refresh}>
        Refresh invitations
      </Button>
    </SectionCard>
  );
}
