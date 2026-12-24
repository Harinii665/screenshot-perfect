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

import { privateReceptionSettings } from "@/lib/portal-reception";
import { receptionLanguages, type Language } from "@/lib/receptionist";

export function ReceptionControl({ w, refresh }: Props) {
  const c = w.clinic;
  const settings = privateReceptionSettings(c);
  const [draft, set] = useState(settings);
  if (
    !w.organization.isFictional ||
    w.role !== "administrator" ||
    !c?.version ||
    !c.reception ||
    !draft
  )
    return <p>Reception settings unavailable. Refresh this test organisation.</p>;
  const { profile, ...routing } = draft;
  const change: AdminChange = {
    kind: "reception",
    organizationId: w.organization.id,
    version: c.version,
    ...routing,
    languages: profile.languages,
    defaultLanguage: profile.defaultLanguage,
    greetings: profile.greetings,
  };
  function select(lang: Language) {
    if (!draft) return;
    const enabled = profile.languages.includes(lang);
    const languages = enabled
      ? profile.languages.filter((l) => l !== lang)
      : [...profile.languages, lang];
    if (!languages.length) return;
    set({
      ...draft,
      profile: {
        ...profile,
        languages,
        defaultLanguage: languages.includes(profile.defaultLanguage)
          ? profile.defaultLanguage
          : languages[0]!,
      },
    });
  }
  return (
    <section className="rounded-xl bg-card border p-5 space-y-5 text-sm">
      <h2 className="font-semibold text-lg">Call routing</h2>
      <p>
        {c.name} · {c.opensAt}–{c.closesAt} · {c.timezone}. Edit clinic hours separately below.
        Refresh other open workspaces after saving.
      </p>
      <label className="block">
        Answering mode
        <select
          className={field}
          value={draft.mode}
          onChange={(e) => set({ ...draft, mode: e.target.value as typeof draft.mode })}
        >
          <option value="hybrid">Hybrid · staff first, then AI</option>
          <option value="ai">AI first</option>
          <option value="human">Staff only</option>
        </select>
      </label>
      <label className="block">
        Staff answer timeout · {draft.timeout} seconds
        <input
          type="range"
          min="5"
          max="120"
          step="1"
          className="mt-2 block w-full accent-primary"
          value={draft.timeout}
          onChange={(e) => set({ ...draft, timeout: Number(e.target.value) })}
        />
      </label>
      <p>
        Also used for transfers. Hybrid mode waits this long on normal calls. The busy and closed
        scenarios can route directly to AI.
      </p>
      {(
        [
          ["overflow", "Answer immediately when all staff are busy"],
          ["afterHours", "Answer immediately in the clinic closed scenario"],
          ["handover", "Allow transfer to staff"],
          ["callback", "Allow callback requests"],
          ["languageSwitch", "Allow language switching and automatic cloud speech detection"],
        ] as const
      ).map(([k, label]) => (
        <label key={k} className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-primary"
            disabled={
              draft.mode === "human" ||
              ((k === "overflow" || k === "afterHours") && draft.mode !== "hybrid")
            }
            checked={draft[k]}
            onChange={(e) => set({ ...draft, [k]: e.target.checked })}
          />
          {label}
        </label>
      ))}
      <fieldset className="border-t pt-4 flex gap-4 flex-wrap">
        <legend className="font-semibold">Enabled languages</legend>
        {receptionLanguages.map((l) => (
          <label key={l}>
            <input
              type="checkbox"
              checked={profile.languages.includes(l)}
              disabled={profile.languages.length === 1 && profile.languages.includes(l)}
              onChange={() => select(l)}
            />{" "}
            {l}
          </label>
        ))}
      </fieldset>
      <label className="block">
        Default greeting language
        <select
          className={field}
          value={profile.defaultLanguage}
          onChange={(e) =>
            set({ ...draft, profile: { ...profile, defaultLanguage: e.target.value as Language } })
          }
        >
          {profile.languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <p>
        Leave blank for the built-in greeting. Use {"{clinic}"} for the clinic name. Use fictional
        information only.
      </p>
      {profile.languages.map((l) => (
        <label key={l} className="block">
          {l} greeting
          <textarea
            className={field}
            maxLength={300}
            value={profile.greetings[l]}
            onChange={(e) =>
              set({
                ...draft,
                profile: { ...profile, greetings: { ...profile.greetings, [l]: e.target.value } },
              })
            }
          />
        </label>
      ))}
      {!adminChange.safeParse(change).success && (
        <p role="alert">
          Check language selection, timeout and greeting lengths. Avoid repeated clinic
          placeholders.
        </p>
      )}
      <SaveChange
        change={change}
        summary={
          "Save receptionist settings for " +
          c.name +
          "? New calls will use " +
          draft.mode +
          " mode and a " +
          draft.timeout +
          " second timeout."
        }
        refresh={refresh}
      />
    </section>
  );
}
