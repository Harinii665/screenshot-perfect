import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ShieldCheck } from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { MODULES, WORKSPACES } from "@/lib/workspaces";

const TITLE = "Sevanya — Connecting care. Simplifying journeys.";
const DESCRIPTION =
  "An AI-enabled, interoperable healthcare experience and workflow coordination platform that complements existing healthcare systems.";

// No og:image here, so hosting can supply the project's social preview.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to="/portal">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/app/$workspace" params={{ workspace: "patient" }}>
                Explore Demo
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="max-w-3xl py-16 sm:py-24">
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-6xl">
            Sevanya
          </h1>
          <p className="mt-4 text-2xl font-medium tracking-tight text-primary sm:text-3xl">
            Connecting care. Simplifying journeys.
          </p>
          <p className="mt-4 text-lg text-muted-foreground">
            AI-powered healthcare experience and workflow coordination platform
          </p>
          <p className="mt-4 text-base text-muted-foreground">
            Designed to work alongside existing healthcare systems, bringing patients, healthcare
            professionals and operational teams together.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" variant="outline">
              <Link to="/portal">Sign in to your organisation</Link>
            </Button>
            <Button asChild size="lg">
              <Link to="/app/$workspace" params={{ workspace: "patient" }}>
                Explore Demo <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Explore a fictional workflow without an account, or sign in to a private test
            organisation.
          </p>
        </section>

        <section className="border-t py-14">
          <h2 className="text-2xl font-semibold tracking-tight">Five workspaces, one platform</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WORKSPACES.map((ws) => (
              <Link
                key={ws.id}
                to="/app/$workspace"
                params={{ workspace: ws.id }}
                className="rounded-lg border bg-card p-5 transition-colors hover:border-primary/40"
              >
                <ws.icon className="size-5 text-primary" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold">{ws.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{ws.description}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="border-t py-14">
          <h2 className="text-2xl font-semibold tracking-tight">Seven functional modules</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((m) => (
              <div key={m.id} className="rounded-lg border bg-card p-5">
                <div className="flex items-center gap-2">
                  <m.icon className="size-4 text-primary" aria-hidden="true" />
                  <span className="font-mono text-xs text-muted-foreground">{m.id}</span>
                </div>
                <h3 className="mt-2 text-base font-semibold">{m.name}</h3>
                <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                  {m.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t py-14">
          <div className="max-w-3xl rounded-lg border bg-card p-6">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-semibold tracking-tight">
              Responsible AI and human oversight
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              AI in Sevanya organises existing information into drafts that are clearly labelled and
              must be reviewed by a person. It does not diagnose, prescribe, triage or recommend
              treatment.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo />
          <p>Demonstration build · fictional data only</p>
        </div>
      </footer>
    </div>
  );
}
