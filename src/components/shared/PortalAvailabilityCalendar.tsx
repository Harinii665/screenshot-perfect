import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  calendarMonthPlus,
  type AvailabilityDay,
  type MonthAvailability,
} from "@/lib/portal-appointments";

const displayMonth = (month: string) =>
  new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(month + "-01T00:00:00Z"));
const displayDay = (day: string) =>
  new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day + "T00:00:00Z"));

export function PortalAvailabilityCalendar({
  month,
  minMonth,
  maxMonth,
  availability,
  day,
  onMonth,
  onDay,
  onRefresh,
  loading,
  error,
  disabled,
}: {
  month: string;
  minMonth: string;
  maxMonth: string;
  availability: MonthAvailability | null;
  day: string;
  onMonth: (month: string) => void;
  onDay: (day: string) => void;
  onRefresh: () => void;
  loading: boolean;
  error: string;
  disabled: boolean;
}) {
  const firstWeekday = (new Date(month + "-01T00:00:00Z").getUTCDay() + 6) % 7;
  const label = (d: AvailabilityDay) => {
    const count = d.slots.filter((s) => s.available).length;
    return d.state === "past"
      ? "Outside booking window"
      : d.state === "closed"
        ? "Clinic closed"
        : count
          ? count + " available time slots"
          : "No available times";
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Appointment date</p>
      <div className="rounded-lg border p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Previous month"
            disabled={disabled || month <= minMonth}
            onClick={() => onMonth(calendarMonthPlus(month, -1))}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <p aria-live="polite" className="text-sm font-medium">
            {displayMonth(month)}
          </p>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Next month"
            disabled={disabled || month >= maxMonth}
            onClick={() => onMonth(calendarMonthPlus(month, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        {loading ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Checking available dates…
          </p>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : availability ? (
          <div role="group" aria-label="Appointment dates" className="grid grid-cols-7 gap-1">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <span key={d} className="py-1 text-center text-xs text-muted-foreground">
                {d}
              </span>
            ))}
            {Array.from({ length: firstWeekday }, (_, i) => (
              <div key={"empty-" + i} aria-hidden="true" />
            ))}
            {availability.days.map((d) => {
              const enabled = d.state === "available" || d.state === "limited";
              const style =
                d.state === "available"
                  ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                  : d.state === "limited"
                    ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    : "bg-muted text-muted-foreground";
              return (
                <button
                  key={d.date}
                  type="button"
                  aria-label={displayDay(d.date) + " — " + label(d)}
                  title={label(d)}
                  aria-pressed={day === d.date}
                  disabled={disabled || !enabled}
                  onClick={() => onDay(d.date)}
                  className={
                    "min-h-10 rounded-md text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55 " +
                    style +
                    (day === d.date ? " ring-2 ring-primary" : "")
                  }
                >
                  {Number(d.date.slice(-2))}
                </button>
              );
            })}
          </div>
        ) : null}
        {availability && !loading && !error && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <span
                aria-hidden="true"
                className="size-3 rounded-sm bg-emerald-100 border border-emerald-300"
              />{" "}
              Available
            </span>
            <span className="flex items-center gap-1">
              <span
                aria-hidden="true"
                className="size-3 rounded-sm bg-amber-100 border border-amber-300"
              />{" "}
              Partly booked
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden="true" className="size-3 rounded-sm bg-muted border" /> Unavailable
              / closed
            </span>
          </div>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled || loading}
          onClick={onRefresh}
          className="w-full"
        >
          <RefreshCw aria-hidden="true" /> Refresh availability
        </Button>
      </div>
    </div>
  );
}
