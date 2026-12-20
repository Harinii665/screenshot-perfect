import { createFileRoute } from "@tanstack/react-router";
import { AccountPortal } from "@/components/sections/AccountPortal";

export const Route = createFileRoute("/portal")({
  head: () => ({ meta: [{ title: "Sevanya | Sign in" }, { name: "robots", content: "noindex" }] }),
  component: AccountPortal,
});
