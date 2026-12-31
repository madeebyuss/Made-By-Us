import { createClient } from 'npm:@supabase/supabase-js@2';

const OWNER = 'madeebyuss';
const REPOSITORY = 'Made-By-Us';
const BRANCH = 'main';
const CONTENT_PATH = 'apps/website/content.json';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function decodeContent(encoded: string) {
  const binary = atob(encoded.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeContent(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function validateTestimonials(rows: Record<string, unknown>[]) {
  return rows.map(row => {
    const name = String(row.customer_name || '').trim();
    const text = String(row.testimonial_text || '').trim();
    const designation = String(row.designation_company || '').trim();
    const photo = row.profile_image_url ? String(row.profile_image_url).trim() : '';
    const rating = row.rating == null ? null : Number(row.rating);
    if (name.length < 2 || name.length > 120 || text.length < 10 || text.length > 2000 || designation.length > 160) {
      throw new Error('Published testimonial data failed validation.');
    }
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      throw new Error('Published testimonial rating failed validation.');
    }
    if (photo && (!/^https:\/\/[^"'<>\s]+$/i.test(photo) || photo.length > 2048)) {
      throw new Error('Published testimonial image URL failed validation.');
    }
    return { name, company: designation, text, rating, photo, order: Number(row.display_order) };
  });
}

async function buildContent(db: ReturnType<typeof createClient>, supabaseUrl: string) {
  const [contentResult, sectionsResult, testimonialsResult, slotsResult] = await Promise.all([
    db.from('website_content').select('key,published_value,published_at').not('published_value', 'is', null).order('key'),
    db.from('website_sections').select('id,visible_published').order('id'),
    db.from('testimonials').select('id,customer_name,designation_company,testimonial_text,rating,profile_image_url,display_order').eq('is_published', true).order('display_order').order('id'),
    db.from('website_media_slots').select('id,media_id,alt').order('id'),
  ]);
  const queryResults = [
    ['website_content', contentResult],
    ['website_sections', sectionsResult],
    ['testimonials', testimonialsResult],
    ['website_media_slots', slotsResult],
  ] as const;

  for (const [table, result] of queryResults) {
    if (result.error) {
      console.error('publish-website content query failed:', {
        table,
        code: result.error.code,
        message: result.error.message,
        details: result.error.details,
        hint: result.error.hint,
      });
      throw new Error('Could not load the saved website content.');
    }
  }

  const contentRows = contentResult.data || [];
  const values = Object.fromEntries(contentRows
    .filter(row => row.key !== '__testimonials_snapshot')
    .map(row => [row.key, row.published_value]));
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== 'string' || value.length > 5000) throw new Error(`Published website field "${key}" failed validation.`);
  }
  for (const key of ['og.image', 'contact.endpoint']) {
    const value = values[key];
    if (value && !/^https:\/\/[^"'<>\s]+$/i.test(value)) throw new Error(`Published website field "${key}" must be an HTTPS URL.`);
  }
  const show = Object.fromEntries((sectionsResult.data || []).map(row => [row.id, row.visible_published]));
  const testimonialRows = testimonialsResult.data || [];
  const testimonials = validateTestimonials(testimonialRows);
  const mediaIds = [...new Set((slotsResult.data || []).map(row => row.media_id).filter(Boolean))];
  let mediaById: Record<string, string> = {};
  if (mediaIds.length) {
    const { data, error } = await db.from('media').select('id,path').in('id', mediaIds);
    if (error) {
      console.error('publish-website media query failed:', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      throw new Error('Could not load saved website images.');
    }
    mediaById = Object.fromEntries((data || []).map(row => [
      row.id,
      `${supabaseUrl}/storage/v1/object/public/media/${String(row.path).split('/').map(encodeURIComponent).join('/')}`,
    ]));
  }
  const mediaSlots = (slotsResult.data || []).map(row => ({
    id: row.id,
    mediaId: row.media_id,
    url: row.media_id ? mediaById[row.media_id] || '' : '',
    alt: row.alt || '',
  }));
  const publishedAt = contentRows.find(row => row.published_at)?.published_at || new Date().toISOString();
  const output = { version: 1, publishedAt, values, show, mediaSlots, testimonials };
  const serialized = JSON.stringify(output, null, 2) + '\n';
  if (new TextEncoder().encode(serialized).length > 1_000_000) throw new Error('Published website content exceeds the allowed size.');
  return serialized;
}

async function readGitHubFile(headers: HeadersInit) {
  const endpoint = `https://api.github.com/repos/${OWNER}/${REPOSITORY}/contents/${CONTENT_PATH}?ref=${BRANCH}`;
  const response = await fetch(endpoint, { headers });
  if (response.status === 404) return { sha: null, content: null };
  if (!response.ok) throw new Error('Could not read the current website content from GitHub.');
  const result = await response.json();
  if (typeof result.sha !== 'string' || typeof result.content !== 'string') {
    throw new Error('GitHub returned an invalid website content file.');
  }
  return { sha: result.sha, content: decodeContent(result.content) };
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return json({ error: 'Sign in with an authorized Admin account to publish.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const apiKey = request.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY');
  const githubToken = Deno.env.get('GITHUB_TOKEN');
  if (!supabaseUrl || !apiKey || !githubToken) return json({ error: 'Publishing service is not configured.' }, 503);

  const db = createClient(supabaseUrl, apiKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
  });
  const { data: userData, error: authError } = await db.auth.getUser(tokenMatch[1]);
  if (authError || !userData.user) return json({ error: 'Your session is invalid or expired. Sign in again.' }, 401);
  const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', userData.user.id).maybeSingle();
  if (profileError) {
    console.error('publish-website profile lookup failed:', {
      code: profileError.code,
      message: profileError.message,
      details: profileError.details,
      hint: profileError.hint,
    });
    return json({ error: 'Could not verify the Admin role. Check the profiles table and authenticated-user read policy.' }, 503);
  }
  if (!profile || !['owner', 'admin'].includes(profile.role)) return json({ error: 'Only an Owner or Admin can publish website content.' }, 403);

  let serialized: string;
  try { serialized = await buildContent(db, supabaseUrl); }
  catch (error) { return json({ error: error instanceof Error ? error.message : 'Website content failed validation.' }, 400); }

  const githubHeaders = {
    Authorization: `Bearer ${githubToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
  try {
    const existing = await readGitHubFile(githubHeaders);
    let confirmed: string;
    try { confirmed = await buildContent(db, supabaseUrl); }
    catch (error) { return json({ error: error instanceof Error ? error.message : 'Website content failed validation.' }, 400); }
    if (confirmed !== serialized) return json({ error: 'Website content changed during publishing. Review the latest draft and retry.' }, 409);
    if (existing.content === serialized) return json({ ok: true, unchanged: true, commit: null });
    const update = async (sha: string | null) => fetch(
      `https://api.github.com/repos/${OWNER}/${REPOSITORY}/contents/${CONTENT_PATH}`,
      {
        method: 'PUT',
        headers: githubHeaders,
        body: JSON.stringify({
          message: 'Publish website content',
          content: encodeContent(serialized),
          branch: BRANCH,
          ...(sha ? { sha } : {}),
        }),
      },
    );
    const response = await update(existing.sha);
    if (response.status === 409 || response.status === 422) {
      const current = await readGitHubFile(githubHeaders);
      if (current.content === serialized) return json({ ok: true, unchanged: true, commit: null });
      return json({ error: 'A concurrent GitHub update changed website content. Review and retry publishing.' }, 409);
    }
    if (!response.ok) return json({ error: 'GitHub could not save the website content. No deployment was triggered.' }, 502);
    const result = await response.json();
    return json({ ok: true, unchanged: false, commit: result.commit?.sha || null, url: result.commit?.html_url || null });
  } catch {
    return json({ error: 'GitHub publishing failed. Verify the server-side token and repository access, then retry.' }, 502);
  }
});
