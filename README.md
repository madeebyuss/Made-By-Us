# Made By Us: complete project (v0.1.0)

| Folder | What it is |
|---|---|
| `apps/website` | The approved public website (static). Design unchanged; only `data-cms` markers and meta tags were added. |
| `apps/admin` | ONE unified admin app (web + desktop): website management, clients, projects, quotations, payments/receipts, reports, settings. |
| `desktop` | Electron main + preload (contextIsolation on, nodeIntegration off, sandbox on, navigation locked). |
| `shared` | Pure logic shared by the admin, website build and tests (calculations, CSV, website content schema, content applier). |
| `supabase/migrations` | Database schema + Row Level Security + storage buckets (**not applied anywhere yet**). |
| `scripts` | `build-website.mjs` bakes published content into the website. |
| `tests` | Automated tests (`npm test`). |
| `docs` | Architecture, missing-features report, open questions, Windows build guide, test report. |

## Requirements
Node.js 22+ and npm. Windows 10/11 for the installer build.

## Setup
```
npm install
```
(Installing downloads Electron, about 100 MB.)

## Development
```
npm run dev:website        # http://localhost:5174
npm run dev:admin          # http://localhost:5173 (web admin)
npm run desktop:dev        # desktop window; run dev:admin first in another terminal
npm test
```
Without Supabase configuration, development/local mode uses the legacy browser password for backward compatibility. Production builds refuse to run without Supabase Auth. Configure the two browser-safe variables in `apps/admin/.env.local` before deployment.

## Builds
```
npm run build:admin        # apps/admin/dist
npm run website:build [-- content.json]   # apps/website/dist (never overwrites the source page)
npm run desktop:build      # Windows NSIS installer in release/  (run on Windows)
```
Details: `docs/WINDOWS-BUILD.md`.

## Database setup
1. Create a Supabase project. Take a backup if it already holds data.
2. Run `supabase/migrations/0001_init.sql`, `0002_roles.sql`, then `0003_complete_features.sql` in the SQL editor.
3. Create the first user in Supabase Auth, then insert its profile with role `owner`.
4. Copy `.env.example` to `apps/admin/.env.local` and fill in URL + **anon** key only.
5. Deploy `supabase/functions/contact-submit` and configure its server-only environment variables.

## Deployment and blockers
See `docs/DEPLOYMENT.md`. Supabase, Resend, hosting, and code signing credentials are external and have not been configured.
