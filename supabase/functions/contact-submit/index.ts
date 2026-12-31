const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { ...cors, 'Content-Type': 'application/json' },
});

const clean = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON.' }, 400); }

  const name = clean(body.name, 120);
  const email = clean(body.email, 254);
  const phone = clean(body.phone, 30);
  const company = clean(body.company, 160);
  const projectType = clean(body.projectType, 120);
  const message = clean(body.message, 5000);
  const website = clean(body.website, 120);
  const errors: Record<string, string> = {};
  if (name.length < 2) errors.name = 'Please enter your name.';
  if (!emailPattern.test(email)) errors.email = 'Please enter a valid email address.';
  if (phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) errors.phone = 'Please enter a valid phone number.';
  if (!projectType) errors.projectType = 'Please choose a project type.';
  if (message.length < 10) errors.message = 'Please describe your project in at least 10 characters.';
  if (Object.keys(errors).length) return json({ error: 'Please correct the form.', errors }, 400);
  if (website) return json({ ok: true, id: null });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return json({ error: 'Submission service is not configured.' }, 503);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const ipHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))))
    .map((byte) => byte.toString(16).padStart(2, '0')).join('');

  const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const rate = await fetch(`${supabaseUrl}/rest/v1/contact_submissions?select=id&ip_hash=eq.${encodeURIComponent(ipHash)}&created_at=gte.${encodeURIComponent(cutoff)}`, { headers });
  if (!rate.ok) return json({ error: 'Submission service is temporarily unavailable.' }, 503);
  if ((await rate.json()).length >= 5) return json({ error: 'Too many submissions. Please try again later.' }, 429);

  const submission = { name, email, phone, company, project_type: projectType, message, ip_hash: ipHash, source: 'website', email_status: 'pending' };
  const inserted = await fetch(`${supabaseUrl}/rest/v1/contact_submissions`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=representation' },
    body: JSON.stringify(submission),
  });
  if (!inserted.ok) return json({ error: 'Could not save your request.' }, 503);
  const [record] = await inserted.json();

  const resendKey = Deno.env.get('RESEND_API_KEY');
  const to = Deno.env.get('CONTACT_TO_EMAIL');
  let emailStatus = 'not_configured';
  if (resendKey && to) {
    const emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('CONTACT_FROM_EMAIL') || 'Made By Us <onboarding@resend.dev>',
        to: [to],
        reply_to: email,
        subject: `New project inquiry from ${name}`,
        text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone}\nCompany: ${company || '-'}\nProject type: ${projectType}\n\n${message}`,
      }),
    });
    emailStatus = emailResponse.ok ? 'sent' : 'failed';
    if (!emailResponse.ok) {
      const details = (await emailResponse.text()).slice(0, 500);
      await fetch(`${supabaseUrl}/rest/v1/contact_submissions?id=eq.${record.id}`, {
        method: 'PATCH', headers, body: JSON.stringify({ email_status: emailStatus, error_message: details }),
      });
    }
  }
  await fetch(`${supabaseUrl}/rest/v1/contact_submissions?id=eq.${record.id}`, {
    method: 'PATCH', headers, body: JSON.stringify({ email_status: emailStatus }),
  });
  return json({ ok: true, id: record.id });
});
