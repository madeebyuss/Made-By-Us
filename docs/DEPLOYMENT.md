# Production deployment

## 1. Supabase
1. Create a project and take a backup.
2. Apply the migrations **once, in this exact order**, using Supabase CLI migration tracking:
   1. `supabase/migrations/0001_init.sql`
   2. `supabase/migrations/0002_roles.sql`
   3. `supabase/migrations/0003_complete_features.sql`
   4. `supabase/migrations/0004_bookings.sql` (only if it is not already applied; preserve the separately configured booking integration)
   5. `supabase/migrations/0005_testimonials.sql`
3. Keep each release sequential: commit the current migration file and its reviewed changes before applying it. Apply and verify that version before committing/applying the next one. When using `supabase db push`, ensure the checked-out release contains only the intended next migration as pending; the command applies all pending migrations in that checkout.
4. These SQL files are **not generally safe to rerun**. Never manually rerun a completed migration or replay a file after an error.
5. Verify migration history before and after each application:
   - `supabase migration list --linked`
   - In the Supabase SQL Editor, run this read-only query:
     ```sql
     select version, name
     from supabase_migrations.schema_migrations
     order by version;
     ```
   The history should show each expected version exactly once and in order.
6. If a migration partially fails, stop. Do not continue to the next version, retry `db push`, or rerun the SQL file. Preserve the error output and SQL Editor/CLI history; inspect the migration history and actual schema using read-only queries to establish which statements took effect. Treat the migration as partially applied until verified. With an approved backup and operator review, either prepare and review a new forward-only repair migration or restore the project to its pre-migration backup. Update migration history only after verifying the actual schema is consistent; do not mark a partially applied migration complete just to bypass the error.
7. Verify the `payment-proofs` bucket is private and `media` is public-read. Storage delete policies deny deletion while an object path is still referenced by a payment or media record. Failed cleanup paths appear in the admin’s retry panel on the matching Payments or Media screen; retry only after confirming the path is no longer referenced.
8. Verify RLS using separate authenticated sessions for Owner, Admin, Accountant, Project Manager and Staff.

### User provisioning

An authorized project operator creates or invites the user in Supabase Dashboard → Authentication → Users. Copy that Auth user’s UUID, then have an Owner or other trusted database operator create the matching profile in the Supabase SQL Editor. Use the least-privileged role needed:

```sql
insert into public.profiles (id, full_name, role)
select id, '<user-name>', 'staff'::public.app_role
from auth.users
where id = '<auth-user-uuid>'::uuid
on conflict (id) do nothing;
```

Confirm exactly one matching profile row was created and verify its assigned role. If the insert conflicts, stop and inspect the existing profile rather than overwriting its role. Once provisioned, an Owner can change the role in the admin Users screen. Database RLS permits profile role writes only by an Owner; ordinary users cannot assign themselves privileged roles. Do not create users from browser code or expose service-role/Secret API keys to the frontend.

The final Owner guard in `0003_complete_features.sql` serializes profile role changes and deletions. An Owner is considered active while a `profiles` row has role `owner`; banning or disabling an Auth account does not change that profile role. If no Owner can sign in, create or re-enable a trusted Auth user, then restore the Owner role through the SQL editor using the project's privileged database session:
```sql
insert into public.profiles (id, full_name, role)
values ('<recovery-auth-user-uuid>', '<recovery-owner-name>', 'owner')
on conflict (id) do update set full_name = excluded.full_name, role = 'owner';
```
Do not drop the `owner_guard` table or disable its trigger as a recovery measure.

Client updates use the `update_client_fields` RPC: accountants can update only financial/AMC fields, project managers only client/project-contact fields, and Owner/Admin can update all mapped client fields. Direct authenticated `UPDATE` on `clients` is revoked.

## 2. Admin web/Electron
1. Copy `.env.example` to `apps/admin/.env.local`.
2. Set only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Run `npm ci`, `npm test`, `npm run build:admin`.
4. Deploy `apps/admin/dist` to HTTPS hosting, or distribute the Windows installer.
5. Production refuses to start without Supabase configuration.

## 3. Contact form
1. Deploy `supabase/functions/contact-submit`.
2. Set server-only function secrets:
   - `RESEND_API_KEY`
   - `CONTACT_TO_EMAIL`
   - `CONTACT_FROM_EMAIL` (optional)
3. Publish the function URL in the admin Website Settings as `contact.endpoint`.
4. Test validation, honeypot, rate limiting, database status and email delivery.

Never place service-role, database password or Resend credentials in `VITE_*` variables or frontend source.

## 4. Website
1. Apply migration `0005_testimonials.sql` after verifying the migration history; it adds an RLS-protected testimonials table and does not delete existing rows.
2. Deploy `supabase/functions/publish-website` with `supabase functions deploy publish-website`.
3. Configure the Edge Function secret `GITHUB_TOKEN` in Supabase Function Secrets. Use a fine-grained GitHub credential restricted to `madeebyuss/Made-By-Us` with Contents read/write permission. Never put it in `VITE_*` variables, Admin code, browser storage, or chat. The publishing function verifies the caller's access token and reads database content under that user's RLS permissions; it does not need the service-role key.
4. Before enabling automatic publishing, verify in Vercel that the existing production project is connected to `madeebyuss/Made-By-Us`, uses `main` as its production branch, and serves the existing production URL `https://made-by-us-ebon.vercel.app/`. The project must run `npm run website:build` from the repository root and serve `apps/website/dist`; do not change project/domain settings without operator approval. This repository does not contain Vercel project-link metadata, so those external settings cannot be confirmed from source.
5. In Admin, edit content and testimonials, review, and click Publish. The Edge Function writes only `apps/website/content.json`; a successful GitHub commit is not proof that Vercel finished its deployment. Verify the production deployment in Vercel before announcing the live update.
6. For manual builds, run `npm run website:build` to consume the repository content file by default, or `npm run website:build -- <path-to-content.json>` to use an exported snapshot.

## 5. Windows installer
1. Run `npm ci`.
2. Run `npm test`.
3. Run `npm run desktop:build` for a signed build when credentials are available.
4. For unsigned verification, run `npx electron-builder --win nsis --config.win.signAndEditExecutable=false`.
5. Install, launch, authenticate, create records, generate PDFs, restart and uninstall.

## 6. Backup and recovery
- Export JSON backup from Settings before migration or deployment.
- Export the legacy snapshot from Settings → Legacy data migration.
- Restore a validated snapshot through the same migration panel.
- Take a Supabase backup before applying migrations.
- Restore database and storage from Supabase backups; do not run destructive migrations without approval.
