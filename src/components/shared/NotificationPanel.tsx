import type { AppNotification } from "@/data/mock";
import { cn } from "@/lib/utils";

import { EmptyState } from "./States";

export function NotificationPanel({
  items,
  compact = false,
}: {
  items: AppNotification[];
  compact?: boolean;
}) {
  if (items.length === 0) {
    return <EmptyState title="You're all caught up" description="No notifications right now." />;
  }
  return (
    <ul className="divide-y">
      {items.map((n) => (
        <li key={n.id} className={cn("flex gap-3", compact ? "py-2.5" : "py-3.5")}>
          <span
            className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.unread ? "bg-secondary" : "bg-border")}
            aria-label={n.unread ? "Unread" : "Read"}
          />
          <div className="min-w-0 flex-1">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
              <p className={cn("truncate text-sm text-foreground", n.unread && "font-medium")}>{n.title}</p>
              <span className="text-xs text-muted-foreground">{n.time}</span>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">{n.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
