import { createFileRoute } from "@tanstack/react-router";
import { AccountPortal } from "@/components/sections/AccountPortal";

export const Route = createFileRoute("/portal")({
  validateSearch: (search: Record<string, unknown>): { section?: string; recovery?: "reset" } => ({
    ...(typeof search["section"] === "string" && search["section"].length <= 80
      ? { section: search["section"] }
      : {}),
    ...(search["recovery"] === "reset" ? { recovery: "reset" as const } : {}),
  }),
  head: () => ({
    meta: [{ title: "Sevanya | Sign in" }, { name: "robots", content: "noindex" }],
  }),
  component: AccountPortal,
});
