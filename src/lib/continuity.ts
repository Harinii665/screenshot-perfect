import { careAction } from "./continuity.functions";
export type Plan = {
  id: string;
  patient: string;
  name: string;
  date: string;
  doctor: string;
  provider: string;
  state: string;
  booked: string | null;
  start: string | null;
  existing: { id: string; start: string }[];
};
export async function care<T>(org: string, op: string, fields: object = {}): Promise<T> {
  const s = await careAction({ data: { org, body: JSON.stringify({ ...fields, op }) } });
  return JSON.parse(s);
}
export function extractIndex(pages: string[]) {
  return pages
    .flatMap((text, i) =>
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(
          (line) =>
            line &&
            (/\d/.test(line) ||
              /medication|prescription|allerg|follow.up|investigation|treatment|history|review|diagnos/i.test(
                line,
              )),
        )
        .map((line) => ({ page: i + 1, line })),
    )
    .slice(0, 12);
}
export function planReminder(p: Plan) {
  return !["Completed", "In progress"].includes(p.state);
}
