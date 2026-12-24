import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/shared/SectionCard";
import { acceptInvitation, createInvitation, revokeInvitation } from "@/lib/portal.functions";
import { ROLE_WORKSPACE, type AppRole, type PortalWorkspace } from "@/lib/portal-types";

const field = "w-full rounded-md border bg-background p-2.5 text-sm";

export function InvitationAcceptance({ refresh }: { refresh: () => void }) {
  const [token, setToken] = useState("");
  useEffect(() => {
    const pending = sessionStorage.getItem("sevanya.join");
    if (pending) setToken(pending);
  }, []);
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
              sessionStorage.removeItem("sevanya.join");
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
export function InvitePanel({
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
            </Button>{" "}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(location.origin + "/portal#invite=" + token).then(
                  () =>
                    setMessage(
                      "Private invitation link copied. Share only with the intended recipient.",
                    ),
                  () => setMessage("Copy the code manually."),
                )
              }
            >
              Copy invitation link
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
