import { Clock } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { patientName, type Task } from "@/data/mock";
import { cn } from "@/lib/utils";

import { StatusBadge } from "./StatusBadge";

export function TaskCard({
  task,
  done,
  onToggle,
}: {
  task: Task;
  done: boolean;
  onToggle?: ((id: string) => void) | undefined;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-card p-4">
      <Checkbox
        checked={done}
        onCheckedChange={() => onToggle?.(task.id)}
        disabled={!onToggle}
        aria-label={`Mark "${task.title}" as done`}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium text-foreground", done && "text-muted-foreground line-through")}>
          {task.title}
        </p>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">
          {task.patientId ? `${patientName(task.patientId)} · ${task.patientId}` : "No patient linked"}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {task.due}
          </span>
          <StatusBadge status={`${task.priority} priority`} tone={task.priority === "High" ? "error" : task.priority === "Medium" ? "warning" : "neutral"} />
        </div>
      </div>
    </div>
  );
}
