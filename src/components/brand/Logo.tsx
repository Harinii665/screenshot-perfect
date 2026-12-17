import { cn } from "@/lib/utils";

/** Sevanya mark: a connected S-shaped care journey with two endpoints. */
export function LogoMark({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path
        d="M23 8.5H13.5a4.1 4.1 0 0 0 0 8.2h5a3.9 3.9 0 0 1 0 7.8H9"
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23" cy="8.5" r="2" fill="var(--accent)" />
      <circle cx="9" cy="24.5" r="2" fill="var(--accent)" />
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
          Seva<span className="text-primary">nya</span>
        </span>
      )}
    </span>
  );
}
