import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** Link to a workspace section; an empty section is the workspace dashboard. */
export function SectionLink({
  workspace,
  section = "",
  className,
  onClick,
  children,
}: {
  workspace: string;
  section?: string;
  className?: string | undefined;
  onClick?: (() => void) | undefined;
  children: ReactNode;
}) {
  if (!section) {
    return (
      <Link to="/app/$workspace" params={{ workspace }} className={className} onClick={onClick}>
        {children}
      </Link>
    );
  }
  return (
    <Link
      to="/app/$workspace/$section"
      params={{ workspace, section }}
      className={className}
      onClick={onClick}
    >
      {children}
    </Link>
  );
}
