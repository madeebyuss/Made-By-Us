import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('user provisioning uses a privileged operator and keeps role writes Owner-only', () => {
  const docs = read('../docs/DEPLOYMENT.md');
  const usersUi = read('../apps/admin/src/modules.js');
  const initSql = read('../supabase/migrations/0001_init.sql');
  assert.match(docs, /Supabase Dashboard.*Authentication.*Users/i);
  assert.match(docs, /insert into public\.profiles[\s\S]*from auth\.users[\s\S]*on conflict \(id\) do nothing/i);
  assert.match(usersUi, /Supabase SQL Editor[\s\S]*Only an Owner can change roles/i);
  assert.match(initSql, /create policy profiles_owner_write on public\.profiles for all using \(public\.my_role\(\) = 'owner'\) with check \(public\.my_role\(\) = 'owner'\)/i);
});

test('deployment instructions require sequential tracked migrations and safe partial-failure recovery', () => {
  const docs = read('../docs/DEPLOYMENT.md');
  const first = docs.indexOf('supabase/migrations/0001_init.sql');
  const second = docs.indexOf('supabase/migrations/0002_roles.sql');
  const third = docs.indexOf('supabase/migrations/0003_complete_features.sql');
  assert.ok(first >= 0 && first < second && second < third);
  assert.match(docs, /Never manually rerun a completed migration/i);
  assert.match(docs, /supabase migration list --linked/);
  assert.match(docs, /If a migration partially fails, stop[\s\S]*forward-only repair migration/i);
});
