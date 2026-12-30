# Book a Call

The website and Admin Panel include a local preview flow. In preview mode, bookings and availability are stored in the browser; no request is sent to Supabase, no calendar event or Meet link is created, and no email is sent.

The live Edge Function and proposed database migration are included but have **not** been applied or deployed. The repository's migrations define `profiles.role` and `public.is_admin()` for the `owner` and `admin` roles; the deployed database schema was not queried during this integration. Review the migration against that live schema before applying it. Do not apply it without explicit approval.

## Live setup

1. Review `supabase/migrations/0004_bookings.sql` against the deployed schema and role policies. Back up the database, then apply only after approval.
2. Create a Google Cloud OAuth client for the calendar-owning account, enable Calendar API scopes `calendar.events` and `calendar.freebusy`, and obtain a refresh token. Refresh tokens issued while the OAuth consent screen is in Testing can expire after seven days.
3. Configure server-only Edge Function secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`, `ALLOWED_ORIGINS`, and `SITE_URL`. Never put Google credentials or a Supabase service-role key in website/admin code or any `VITE_*` setting.
4. Deploy the booking Edge Function with JWT gateway verification disabled for its public booking routes (for example, `supabase functions deploy booking --no-verify-jwt`). The function validates the existing Supabase session and `owner`/`admin` role itself on every `/admin/*` endpoint. Keep `ALLOWED_ORIGINS` restricted to the production website origin.
5. To enable the public flow, set `mode: 'api'`, `apiUrl`, `anonKey` (the existing browser-safe anon key only), and the calendar timezone in `apps/website/booking-config.js`. Keep `mode: 'mock'` until the backend and migration are ready.
6. To enable live appointments in the admin build, set `VITE_BOOKING_API_URL` to the deployed function URL. The panel obtains its bearer token from the existing Supabase session and uses the existing anon key; without this setting or an authenticated remote session, it stays in local preview.
7. Test a real booking, calendar invitation, Meet link, reschedule and cancellation with the actual Google account and deployed function before describing them as live.

No Google OAuth, Supabase migration, deployment, or live booking test was performed as part of this integration.
