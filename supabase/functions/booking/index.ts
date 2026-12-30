// Supabase Edge Function entrypoint. Deploy with: supabase functions deploy booking
// Secrets (never in frontend code): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_CALENDAR_ID, ALLOWED_ORIGINS, SITE_URL.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createHandler } from './handler.js';
import { createGoogle } from './google.js';
import { createSupabaseStore } from './store.supabase.js';
const env = Deno.env.toObject();
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
// Admin check: valid Supabase session AND an admin role. ADAPT the table/column/role names to the existing project's authorization model.
async function verifyAdmin(token: string) {
  const { data, error } = await db.auth.getUser(token); if (error || !data.user) return false;
  const { data: p } = await db.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
  return !!p && ['owner', 'admin'].includes(p.role);
}
Deno.serve(createHandler({ store: createSupabaseStore(db), google: createGoogle(env), verifyAdmin, env }));
