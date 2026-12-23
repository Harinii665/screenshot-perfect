import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ROLE_WORKSPACE, type PortalWorkspace } from "@/lib/portal-types";
import { adminChange, type AdminChange } from "@/lib/portal-admin";
import { changePortalAdmin } from "@/lib/portal.functions";

type Member = PortalWorkspace["members"][number];
type Props = { w: PortalWorkspace; refresh: () => void };
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const field = "mt-1 block w-full rounded-md border bg-background px-3 py-2 text-sm";
const staff = ["operations_staff", "management", "administrator"] as const;

function SaveChange({
  change,
  summary,
  refresh,
}: {
  change: AdminChange;
  summary: string;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (busy || !adminChange.safeParse(change).success || !window.confirm(summary)) return;
    setBusy(true);
    setError("");
    try {
      const result = await changePortalAdmin({ data: change });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Change saved");
      refresh();
    } catch {
      setError("Save not confirmed. Refresh records before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <Button
        size="sm"
        disabled={busy || !adminChange.safeParse(change).success}
        onClick={() => void save()}
      >
        {busy ? "Saving…" : "Review and save"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function MemberControl({ w, member: m, refresh }: Props & { member: Member }) {
  const [role, setRole] = useState(m.role);
  const [active, setActive] = useState(m.isActive);
  if (w.role !== "administrator" || !w.organization.isFictional || m.isSelf !== false)
    return m.isSelf ? <span className="text-xs">Your account</span> : null;
  const linked = m.role === "doctor" || m.role === "patient";
  return (
    <details className="w-full rounded-lg bg-muted/40 p-3">
      <summary className="cursor-pointer font-medium text-primary">Edit access</summary>
      <div className="mt-3 space-y-3">
        {linked ? (
          <p>Linked roles require an invitation. Only access status can change here.</p>
        ) : (
          <label className="block">
            Workspace role
            <select
              className={field}
              value={role}
              onChange={(e) => setRole(e.target.value as Member["role"])}
            >
              {staff.map((r) => (
                <option key={r} value={r}>
                  {ROLE_WORKSPACE[r]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Active access
        </label>
        <SaveChange
          refresh={refresh}
          change={{
            kind: "membership",
            organizationId: w.organization.id,
            membershipId: m.id,
            previousActive: m.isActive,
            previousRole: m.role,
            role,
            active,
          }}
          summary={[
            "Change access in " + w.organization.name + " for " + m.name + " (" + m.email + ")?",
            ROLE_WORKSPACE[m.role] +
              " · " +
              (m.isActive ? "Active" : "Inactive") +
              " → " +
              ROLE_WORKSPACE[role] +
              " · " +
              (active ? "Active" : "Inactive"),
          ].join("\n")}
        />
      </div>
    </details>
  );
}

export function HoursControl({ w, refresh }: Props) {
  const c = w.clinic;
  const [opens, setOpens] = useState(c?.opensAt ?? "");
  const [closes, setCloses] = useState(c?.closesAt ?? "");
  const [selected, setSelected] = useState(c?.workingDays ?? []);
  if (w.role !== "administrator" || !w.organization.isFictional || !c?.version) return null;
  const changed =
    opens !== c.opensAt ||
    closes !== c.closesAt ||
    days.some((_, i) => selected.includes(i) !== c.workingDays.includes(i));
  const change: AdminChange = {
    kind: "hours",
    version: c.version,
    organizationId: w.organization.id,
    opens,
    closes,
    days: selected,
  };
  return (
    <details className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium text-primary">
        Edit clinic hours and working days
      </summary>
      <div className="mt-3 space-y-4">
        <p>
          Times use {c.timezone}. Changes affect future booking options. Existing appointments stay
          in place.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Opens
            <input
              type="time"
              className={field}
              value={opens}
              onChange={(e) => setOpens(e.target.value)}
            />
          </label>
          <label>
            Closes
            <input
              type="time"
              className={field}
              value={closes}
              onChange={(e) => setCloses(e.target.value)}
            />
          </label>
        </div>
        <fieldset>
          <legend>Working days</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {days.map((day, i) => (
              <label key={day} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <input
                  type="checkbox"
                  checked={selected.includes(i)}
                  onChange={() =>
                    setSelected((prev) =>
                      prev.includes(i)
                        ? prev.filter((n) => n !== i)
                        : [...prev, i].sort((a, b) => a - b),
                    )
                  }
                />
                {day}
              </label>
            ))}
          </div>
        </fieldset>
        {changed &&
          (adminChange.safeParse(change).success ? (
            <SaveChange
              change={change}
              refresh={refresh}
              summary={
                "Update " +
                c.name +
                " in " +
                w.organization.name +
                " to " +
                opens +
                "–" +
                closes +
                " (" +
                c.timezone +
                ") on " +
                selected.map((i) => days[i]).join(", ") +
                "?"
              }
            />
          ) : (
            <p role="alert">Select at least one day and an opening time before closing.</p>
          ))}
      </div>
    </details>
  );
}
