import { EmptyState } from "./States";

export interface TimelineItem {
  id: string;
  title: string;
  detail?: string | undefined;
  time: string;
}

export function ActivityTimeline({ items }: { items: TimelineItem[] }) {
  if (items.length === 0) {
    return <EmptyState title="No activity yet" description="Events will appear here as they happen." />;
  }
  return (
    <ol className="relative ml-1.5 border-l pl-6">
      {items.map((item) => (
        <li key={item.id} className="relative pb-5 last:pb-0">
          <span
            className="absolute -left-[1.84rem] top-1.5 size-2.5 rounded-full border-2 border-primary bg-card"
            aria-hidden="true"
          />
          <p className="text-xs text-muted-foreground">{item.time}</p>
          <p className="mt-0.5 text-sm font-medium text-foreground">{item.title}</p>
          {item.detail && <p className="mt-0.5 text-sm text-muted-foreground">{item.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
