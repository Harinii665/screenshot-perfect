import { useState, useEffect } from "react";
import type { PortalWorkspace as W } from "./portal-types";
import { care } from "./continuity";
export const field = "rounded-lg border p-2 bg-background max-w-full";
export function useCare<T>(
  w: W,
  op: string,
  patient?: string,
  from?: string,
  to?: string,
  skip = false,
) {
  const org = w.organization.id;
  const [revision, reload] = useState(0);
  const key = JSON.stringify([org, w.role, op, patient, from, to, revision]);
  const [value, set] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (skip) return;
    let live = true;
    let serial = 0;
    async function read() {
      if (document.hidden) return;
      const n = ++serial;
      try {
        const data = await care<T>(org, op, { patient, from, to });
        if (live && n === serial) set({ data, key });
      } catch {
        if (live && n === serial)
          set({
            key,
            error: "Could not load this section. Check the workspace update and refresh.",
          });
      }
    }
    void read();
    const id = setInterval(read, 60000);
    document.addEventListener("visibilitychange", read);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", read);
    };
  }, [org, key, op, patient, from, to, skip, w]);
  return { ...(value?.key === key ? value : {}), reload: () => reload((i) => i + 1) };
}
export function useAction(w: W) {
  const [pending, start] = useState(false);
  const [message, say] = useState("");
  async function run<T>(op: string, fields: object, done: (value: T) => void) {
    if (pending) return;
    start(true);
    say("");
    try {
      done(await care<T>(w.organization.id, op, fields));
    } catch {
      say("Action not confirmed. Refresh to check the record before retrying.");
    } finally {
      start(false);
    }
  }
  return { run, pending, message };
}
