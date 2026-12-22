import { createFileRoute } from "@tanstack/react-router";
import {
  parsePublicInfo,
  SevanyaLanding,
  type PublicInfo,
} from "@/components/sections/SevanyaLanding";

const TITLE = "Sevanya — Connecting care. Simplifying journeys.";
const DESCRIPTION =
  "Explore Sevanya, an AI-enabled connected healthcare workflow prototype for patients, clinicians and hospital teams.";

// The information views use bounded search parameters and independent shareable
// URLs; workspace routes and generated route files stay unchanged.
export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { info?: PublicInfo } => {
    const info = parsePublicInfo(search["info"]);
    return info ? { info } : {};
  },
  head: () => ({
    meta: [
      { name: "description", content: DESCRIPTION },
      { title: TITLE },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { info } = Route.useSearch();
  return <SevanyaLanding info={info} />;
}
