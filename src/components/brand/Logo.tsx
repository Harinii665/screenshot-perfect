import { cn } from "@/lib/utils";

/** CareFlow mark: a care pulse that flows into a connected node. */
export function LogoMark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path
        d="M6 17h4.5l2.5-6.5 4 12 2.6-5.5H22"
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="25" cy="17" r="2.2" fill="var(--accent)" />
    </svg>
  );
}

export function Logo({
  className,
  hideWordmark = false,
}: {
  className?: string | undefined;
  hideWordmark?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!hideWordmark && (
        <span className="text-[1.05rem] font-semibold tracking-tight text-foreground">
          Care<span className="text-primary">Flow</span>
        </span>
      )}
    </span>
  );
}
