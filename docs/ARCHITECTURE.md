# Architecture

```
Visitors ──► apps/website (static HTML) ◄── scripts/build-website.mjs ◄── apps/website/content.json
                                                                              ▲ committed by
Admin (browser or Electron) ── apps/admin ── store.js ─► Supabase (Postgres + Auth + Storage, RLS)
                                                        └─► publish-website Edge Function ─► GitHub main ─► Vercel
```

## Unified admin
One app, one sidebar, one login. `legacy.js` is the approved internal admin (clients, quotation PDF, receipt PDF, settings/backup) carried over with minimal changes. `modules.js` adds the router, dashboard, website management, projects, payments and proofs, history, reports and users. New modules use only `store.js`, so moving to a backend means replacing one adapter. `legacy.js` still reads and writes localStorage directly and must be moved onto the adapter (pending).

## Website content management
The Admin saves edits as a Supabase draft. Publish validates and stores the snapshot, then invokes the authenticated `publish-website` Edge Function. The function independently verifies the user's Owner/Admin profile, reads the published snapshot, and writes only `apps/website/content.json` on `madeebyuss/Made-By-Us:main`. It skips identical content and uses GitHub's file SHA to reject concurrent changes. GitHub credentials exist only in Edge Function secrets. The existing `website:build` script consumes the committed content file by default and outputs `apps/website/dist`.

The GitHub commit triggers Vercel only if the Vercel production project is connected to this repository and deploys `main`. Those external project settings are not stored in this repository and must be verified before relying on automatic production deployment. Production URL remains `https://made-by-us-ebon.vercel.app/`.

- Editable: hero text, section headings and descriptions, footer text, footer contact lines, meta title/description, Open Graph tags, section visibility, and approved testimonials.
- Testimonials are stored in Supabase, default to unpublished, and render in display order only after an authorized Admin publishes a website snapshot. Do not enter fabricated client statements or identifying details.
- Layout, project cards, services, process steps and other hardcoded site design remain code-managed.
- Exported `content.json` remains available for review/manual build workflows.

## Desktop
Electron loads `apps/admin/dist` over `file://` (or the dev server). The renderer has no Node access. The preload exposes only `isDesktop`, `version()` and `saveFile()` (validated, not used by the UI yet). Navigation and new windows are restricted; external https links open in the system browser. Strict CSP in `apps/admin/index.html`. Secrets never reach the renderer: the app only ever needs the Supabase anon key.

## Database (`supabase/migrations/0001_init.sql`, not applied anywhere)
profiles (owner/admin/staff), clients, client_vault (admin only), projects, quotations + items, payments, receipts, website_content, website_sections, media, audit_log, document_counters with `next_document_number()` for transactional numbering. RLS on every table. payment-proofs bucket private; media bucket public-read, admin-write.
