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

test('testimonials are additive and publicly readable only while published', () => {
  const sql = migration('0005_testimonials.sql');
  assert.match(sql, /create table public\.testimonials/i);
  assert.match(sql, /customer_name text not null/i);
  assert.match(sql, /testimonial_text text not null/i);
  assert.match(sql, /rating smallint check[\s\S]*between 1 and 5/i);
  assert.ok(sql.includes("profile_image_url text check (profile_image_url is null or profile_image_url ~ '^https://[^[:space:]]+$')"));
  assert.match(sql, /is_published boolean not null default false/i);
  assert.match(sql, /display_order integer not null default 0/i);
  assert.match(sql, /for select using \(is_published or public\.is_admin\(\)\)/i);
  assert.match(sql, /for insert with check \(public\.is_admin\(\)\)/i);
  assert.match(sql, /for update using \(public\.is_admin\(\)\) with check \(public\.is_admin\(\)\)/i);
  assert.match(sql, /for delete using \(public\.is_admin\(\)\)/i);
  const save = sql.match(/create or replace function public\.save_website_snapshot\([\s\S]*?\$\$;/i)?.[0];
  assert.ok(save, 'website snapshot RPC should be defined');
  assert.match(save, /security invoker/i);
  assert.match(save, /if not public\.is_admin\(\) then raise exception 'not allowed'/i);
  assert.match(save, /if p_mode is null or p_mode not in \('draft', 'published'\)/i);
  assert.match(save, /draft_value = excluded\.draft_value/i);
  assert.match(save, /published_value = excluded\.published_value/i);
  assert.match(sql, /grant execute on function public\.save_website_snapshot\(text, jsonb, jsonb, timestamptz, jsonb\) to authenticated/i);
});

test('website snapshots replace only the requested content and section mode', () => {
  const sql = migration('0005_testimonials.sql');
  const save = sql.match(/create or replace function public\.save_website_snapshot\([\s\S]*?\$\$;/i)?.[0];
  assert.ok(save, 'website snapshot RPC should be defined');
  const draft = save.split("if p_mode = 'draft' then")[1].split(/\n\s*else\s*\n/)[0];
  const published = save.split(/\n\s*else\s*\n/).pop();
  assert.match(draft, /update public\.website_content set draft_value = null/i);
  assert.match(draft, /update public\.website_sections set visible_draft = true/i);
  assert.doesNotMatch(draft, /published_value\s*=|visible_published\s*=/i);
  assert.match(published, /update public\.website_content set published_value = null/i);
  assert.match(published, /update public\.website_sections set visible_published = true/i);
  assert.doesNotMatch(published, /draft_value\s*=|visible_draft\s*=/i);
});

test('inquiry status support adds the existing form phone field and scoped callback updates', () => {
  const sql = migration('0007_inquiry_admin.sql');
  assert.match(sql, /alter table public\.contact_submissions\s+add column if not exists phone text/i);
  assert.match(sql, /grant update \(status\) on table public\.website_requests to authenticated/i);
  assert.match(sql, /for update\s+to authenticated/i);
  assert.match(sql, /p\.role in \('owner', 'admin'\)/i);
  assert.match(sql, /with check/i);
  assert.doesNotMatch(sql, /delete from|drop table|truncate/i);
});
