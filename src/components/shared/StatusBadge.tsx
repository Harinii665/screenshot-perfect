import { cn } from "@/lib/utils";

export type Tone = "success" | "warning" | "error" | "info" | "neutral";

const TONE_CLASS: Record<Tone, string> = {
  success: "border-success/25 bg-success/10 text-success",
  warning: "border-warning/25 bg-warning/10 text-warning",
  error: "border-destructive/25 bg-destructive/10 text-destructive",
  info: "border-primary/20 bg-accent text-accent-foreground",
  neutral: "border-border bg-muted text-muted-foreground",
};

const STATUS_TONE: Record<string, Tone> = {
  Completed: "success", Complete: "success", Reviewed: "success", Resolved: "success", Done: "success",
  Accepted: "success", "Appointment booked": "success", Operational: "success", "Success (simulated)": "success",
  Confirmed: "info", "Checked in": "info", "In consultation": "info", "In progress": "info",
  Scheduled: "info", Sent: "info", Acknowledged: "info", Simulated: "info", Medium: "warning",
  Waiting: "warning", Pending: "warning", Due: "warning", "Awaiting review": "warning",
  "Awaiting response": "warning", "Result pending": "warning", New: "warning", "Warning (simulated)": "warning",
  Cancelled: "error", "No-show": "error", Overdue: "error", High: "error", "Failed (simulated)": "error",
  Open: "warning",
};

export function statusTone(status: string): Tone {
  return STATUS_TONE[status] ?? "neutral";
}

export function StatusBadge({
  status,
  tone,
  className,
}: {
  status: string;
  tone?: Tone | undefined;
  className?: string | undefined;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        TONE_CLASS[tone ?? statusTone(status)],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {status}
    </span>
  );
}
