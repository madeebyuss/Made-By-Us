import { createClient } from 'npm:@supabase/supabase-js@2';

const env = Deno.env.toObject();
const db = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

const allowed = (env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(x => x.trim())
  .filter(Boolean);

function headers(req: Request) {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': allowed.length
      ? (allowed.includes(origin) ? origin : allowed[0])
      : '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin'
  };
}

function reply(req: Request, status: number, data: unknown) {
  return new Response(JSON.stringify(data), {
    status,
    headers: headers(req)
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: headers(req) });
  }

  if (req.method !== 'POST') {
    return reply(req, 405, { error: 'method_not_allowed' });
  }

  const origin = req.headers.get('origin') || '';
  if (allowed.length && !allowed.includes(origin)) {
    return reply(req, 403, { error: 'origin_not_allowed' });
  }

  try {
    const input = await req.json();

    // Hidden honeypot field for basic bot protection.
    if (input.website) return reply(req, 200, { ok: true });

    const name = String(input.name || '').trim();
    const phone = String(input.phone || '').trim();
    const email = String(input.email || '').trim();
    const preferredTime = String(input.preferredTime || '').trim();
    const message = String(input.message || '').trim();

    const digits = phone.replace(/\D/g, '');

    if (name.length < 2 || name.length > 120) {
      return reply(req, 422, { error: 'Please enter your name.' });
    }
    if (digits.length < 7 || digits.length > 15) {
      return reply(req, 422, { error: 'Please enter a valid phone number.' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return reply(req, 422, { error: 'Please enter a valid email address.' });
    }

    const { data, error } = await db
      .from('website_requests')
      .insert({
        request_type: 'callback',
        name,
        phone,
        email: email || null,
        preferred_time: preferredTime || null,
        message: message || null
      })
      .select('id')
      .single();

    if (error) throw error;

    return reply(req, 201, { ok: true, requestId: data.id });
  } catch (error) {
    console.error('Website callback request failed:', error);
    return reply(req, 500, { error: 'Could not submit your request. Please try again.' });
  }
});