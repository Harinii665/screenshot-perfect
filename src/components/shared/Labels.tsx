import { FlaskConical, ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";

/** Marks information that comes from the (fictional) verified record. */
export function VerifiedLabel({ className }: { className?: string | undefined }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium text-success", className)}>
      <ShieldCheck className="size-3.5" aria-hidden="true" />
      Verified record
    </span>
  );
}

/** Marks charts, numbers or services that are illustrative or simulated. */
export function IllustrativeLabel({ children = "Illustrative data" }: { children?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
      <FlaskConical className="size-3" aria-hidden="true" />
      {children}
    </span>
  );
}
