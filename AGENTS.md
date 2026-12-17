<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## CareFlow architecture

- Routing is TanStack Router (file-based), not React Router: the stack is fixed, so the brief's React Router request is met with it.
- Workspaces and their navigation are data, in `src/lib/workspaces.ts`; one layout route (`app.$workspace.tsx`) and one section route (`app.$workspace.$section.tsx`) render all of them. Add a screen by adding a component to `src/components/sections/registry.tsx` and setting `ready: true` on its nav item, never by adding a route file per screen. Why: 60+ screens share one shell and must not drift.
- All demo data lives in `src/data/mock.ts` with shared IDs (PT-, PR-, APT-), fixed to the demo date; screens read it through helpers or `useDemoStore`, never inline their own records. Why: related screens must stay coherent, and fixed dates avoid hydration mismatches.
- Reusable UI goes in `src/components/shared`; workspace dashboards in `src/components/dashboards`; section screens in `src/components/sections`.
- Search text, filters and tabs are URL search params on the section routes.
- No backend yet: when adding one, replace the mock module's readers with server functions rather than calling data stores from components.
