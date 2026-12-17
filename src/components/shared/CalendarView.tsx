import { Calendar } from "@/components/ui/calendar";
import { DEMO_TODAY } from "@/data/mock";

function toDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
}

/** Month view that marks days with appointments. Anchored to the demo date. */
export function CalendarView({ dates }: { dates: string[] }) {
  const today = toDate(DEMO_TODAY);
  return (
    <div>
      <Calendar
        mode="multiple"
        selected={dates.map(toDate)}
        today={today}
        defaultMonth={today}
        onSelect={() => undefined}
        className="mx-auto p-0"
      />
      <p className="mt-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <span className="size-2.5 rounded-sm bg-primary" aria-hidden="true" />
        Days with an appointment
      </p>
    </div>
  );
}
