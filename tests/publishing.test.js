import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('GitHub publishing is server-side, Admin-authorized, limited to the content file, and conflict-aware', () => {
  const fn = read('../supabase/functions/publish-website/index.ts');
  const admin = read('../apps/admin/src/supabase.js') + read('../apps/admin/src/modules.js');
  assert.match(fn, /Deno\.env\.get\('GITHUB_TOKEN'\)/);
  assert.match(fn, /from\('profiles'\)\.select\('role'\)/);
  assert.match(fn, /!\['owner', 'admin'\]\.includes\(profile\.role\)/);
  assert.match(fn, /request\.headers\.get\('apikey'\) \|\| Deno\.env\.get\('SUPABASE_ANON_KEY'\)/);
  assert.match(fn, /global: \{ headers: \{ Authorization: `Bearer \$\{tokenMatch\[1\]\}` \} \}/);
  assert.doesNotMatch(fn, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(fn, /const BRANCH = 'main'/);
  assert.match(fn, /const CONTENT_PATH = 'apps\/website\/content\.json'/);
  assert.match(fn, /if \(existing\.content === serialized\)/);
  assert.match(fn, /confirmed = await buildContent\(db, supabaseUrl\)/);
  assert.match(fn, /confirmed !== serialized/);
  assert.match(fn, /update\(existing\.sha\)/);
  assert.match(fn, /response\.status === 409 \|\| response\.status === 422/);
  assert.doesNotMatch(admin, /GITHUB_TOKEN|gh[pousr]_[A-Za-z0-9_]{20,}/);
});

test('published content queries use deterministic ordering for idempotent commits', () => {
  const fn = read('../supabase/functions/publish-website/index.ts');
  assert.match(fn, /from\('website_content'\)[\s\S]*?\.order\('key'\)/);
  assert.match(fn, /from\('website_sections'\)[\s\S]*?\.order\('id'\)/);
  assert.match(fn, /from\('testimonials'\)[\s\S]*?\.order\('display_order'\)\.order\('id'\)/);
  assert.match(fn, /from\('website_media_slots'\)[\s\S]*?\.order\('id'\)/);
});

test('website build uses the committed content snapshot by default without changing source HTML', () => {
  const script = read('../scripts/build-website.mjs');
  assert.match(script, /path\.join\(root, 'apps\/website\/content\.json'\)/);
  assert.match(script, /applyContent\(fs\.readFileSync\(src, 'utf8'\), content\)/);
  assert.match(script, /apps\/website\/dist/);
});
