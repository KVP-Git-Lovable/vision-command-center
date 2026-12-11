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
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Vision architecture
- Public routes render read-only demo data; signed-in workspace reads use the generated browser client and organization/site RLS so demo preview never exposes customer data.
- Vision analysis, detection drafting, and natural-language filter translation use authenticated server functions; model calls stay behind a server-only VisionAdapter so providers can be changed without changing the pipeline.
- Camera frames are JPEGs downscaled in the browser; durable frame_checks drive temporal confirmation and private image paths are organization/site scoped.
- Review state changes use a transactional database function with site authorization and audit recording so UI controls cannot bypass access rules.
- Each content screen is a top-level SSR route inside the shared Quickapp shell; sign-in is inline for mutations rather than redirecting public preview pages.
- Priority changes scale camera sampling from its base interval; overdue escalation and camera health run on authenticated ingest and the managed 5-minute job so monitoring does not depend on an open browser.
- External ingest credentials are random, stored only as hashes, and returned once to the administrator; site-scoped relay keys cover all cameras at one site while legacy camera-scoped keys remain restricted.
- The on-site relay is a standalone Node + ffmpeg program under `public/relay/`; only its local settings file contains camera URLs and credentials, while the cloud supplies sampling, monitoring hours and daily caps.
- Relay directory URLs `/public/relay` and `/relay` redirect to Sites & Cameras; downloadable files remain at `/relay/<filename>` because public assets are served from the site root.
- Paid AI use is gated per picture by the workspace's daily budget (hard stop) and an even per-camera pace; a quick first look precedes full analysis, and counts and spend accumulate in `camera_daily_usage` through service-only database functions so the cost panel and limits never scan `frame_checks`.
