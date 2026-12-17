import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = name => fs.readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');

test('document numbers keep their full width after 999', () => {
  assert.match(migration('0001_init.sql'), /lpad\(n::text,\s*greatest\(3,\s*length\(n::text\)\),\s*'0'\)/i);
});

test('last Owner changes serialize through the guard row', () => {
  const sql = migration('0003_complete_features.sql');
  assert.match(sql, /create table if not exists public\.owner_guard/i);
  assert.match(sql, /update public\.owner_guard set lock_version = lock_version \+ 1/i);
  assert.match(sql, /count\(\*\).*from public\.profiles where role = 'owner' and id <> old\.id/is);
  assert.match(sql, /before update of role or delete on public\.profiles/i);
});

test('client updates use role-checked RPC and revoke direct authenticated updates', () => {
  const sql = migration('0003_complete_features.sql');
  assert.match(sql, /revoke update on table public\.clients from public, anon, authenticated/i);
  assert.match(sql, /create or replace function public\.update_client_fields\(p_client_id uuid, p_updates jsonb\)/i);
  assert.match(sql, /role_name = 'accountant'.*total_cost.*amc_status.*amc_renewal/is);
  assert.match(sql, /role_name = 'project_manager'.*contacted_on.*demo_on.*handover_on/is);
  assert.match(sql, /grant execute on function public\.update_client_fields\(uuid, jsonb\) to authenticated/i);
});

test('quotation save RPC is invoker-secured, role-checked, field-limited, and atomic', () => {
  const sql = migration('0003_complete_features.sql');
  const match = sql.match(/create or replace function public\.save_quotation_with_items\(p_quotation jsonb, p_items jsonb\)([\s\S]*?)\$\$;/i);
  assert.ok(match, 'quotation save RPC should be defined');
  const functionSql = match[0];
  assert.match(functionSql, /security invoker/i);
  assert.doesNotMatch(functionSql, /security definer/i);
  assert.match(functionSql, /role_name not in \('owner', 'admin', 'accountant'\)/i);
  assert.match(functionSql, /'number'.*'client_id'.*'issued_on'.*'total'/is);
  assert.match(functionSql, /'description'.*'deliverables'.*'quantity'.*'unit_price'.*'amount'.*'line_total'/is);
  assert.ok(functionSql.indexOf("role_name not in ('owner', 'admin', 'accountant')") < functionSql.indexOf('insert into public.quotations'));
  assert.match(functionSql, /on conflict \(id\) do update/i);
  assert.match(functionSql, /delete from public\.quotation_items where quotation_id = v_quotation_id/i);
  assert.match(functionSql, /for item in select value from jsonb_array_elements\(p_items\)/i);
  assert.match(functionSql, /insert into public\.quotation_items[\s\S]*?v_quotation_id/i);
  assert.doesNotMatch(functionSql, /exception\s+when/i);
  assert.match(sql, /revoke all on function public\.save_quotation_with_items\(jsonb, jsonb\) from public, anon/i);
  assert.match(sql, /grant execute on function public\.save_quotation_with_items\(jsonb, jsonb\) to authenticated/i);
});

test('media references restrict deletion and slot replacement is transactional RPC', () => {
  const sql = migration('0003_complete_features.sql');
  assert.match(sql, /media_id uuid not null references public\.media\(id\) on delete restrict/i);
  assert.match(sql, /create or replace function public\.replace_website_media_slots\(p_slots jsonb\)/i);
  assert.match(sql, /delete from public\.website_media_slots;\s*insert into public\.website_media_slots/is);
  assert.match(sql, /grant execute on function public\.replace_website_media_slots\(jsonb\) to authenticated/i);
  assert.match(sql, /coalesce\(old\.usage,\s*'\[\]'::jsonb\)\s+not in\s+\('\[\]'::jsonb,\s*'null'::jsonb\)/i);
});

test('Storage deletion is restricted to unreferenced media and payment proofs', () => {
  const sql = migration('0003_complete_features.sql');
  assert.match(sql, /create policy media_del on storage\.objects for delete using\s*\([\s\S]*public\.can_manage_content\(\)[\s\S]*not exists\s*\(\s*select 1 from public\.media as m\s*where m\.path = storage\.objects\.name\s*\)/i);
  assert.match(sql, /public\.website_media_slots as s\s*join public\.media as m on m\.id = s\.media_id[\s\S]*where m\.path = storage\.objects\.name/i);
  assert.match(sql, /public\.media_usage as u\s*join public\.media as m on m\.id = u\.media_id[\s\S]*where m\.path = storage\.objects\.name/i);
  assert.match(sql, /create policy proofs_del on storage\.objects for delete using\s*\([\s\S]*public\.can_manage_finance\(\)[\s\S]*not exists\s*\(\s*select 1 from public\.payments as p\s*where p\.proof_path = storage\.objects\.name\s*\)/i);
});
