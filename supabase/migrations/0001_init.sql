-- Made By Us: initial schema. NOT yet applied to any database. Review before running.
-- Run in the Supabase SQL editor or via `supabase db push`. Take a backup first if the database holds data.
create extension if not exists pgcrypto;
create type public.app_role as enum ('owner','admin','staff');
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text, role public.app_role not null default 'staff', created_at timestamptz not null default now());
create function public.my_role() returns public.app_role language sql stable security definer set search_path = public as $$ select role from public.profiles where id = auth.uid() $$;
create function public.is_staff() returns boolean language sql stable security definer set search_path = public as $$ select public.my_role() is not null $$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$ select coalesce(public.my_role() in ('owner','admin'), false) $$;
create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

create table public.clients (id uuid primary key default gen_random_uuid(), name text not null, contact_person text, phone text, project_type text, lead_source text,
  contacted_on date, demo_on date, handover_on date, total_cost numeric(12,2) not null default 0 check (total_cost >= 0), amc_status text, amc_renewal date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- Sensitive infrastructure notes are kept apart and visible to admins only. Do not store passwords or API secrets here.
create table public.client_vault (client_id uuid primary key references public.clients(id) on delete cascade, client_gmail text, domain_registrar text, domain_expiry date, db_provider text, db_tier text, api_notes text, updated_at timestamptz not null default now());
create table public.projects (id uuid primary key default gen_random_uuid(), client_id uuid references public.clients(id) on delete set null, title text not null, project_type text, status text not null default 'Lead', start_on date, due_on date, value numeric(12,2) check (value >= 0), notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.quotations (id uuid primary key default gen_random_uuid(), number text not null unique, client_id uuid references public.clients(id) on delete set null, issued_on date not null, valid_until date, title text, total numeric(12,2) not null check (total >= 0), timeline text, domain_notes text, terms jsonb, status text not null default 'Issued', created_by uuid references auth.users(id), created_at timestamptz not null default now());
create table public.quotation_items (id uuid primary key default gen_random_uuid(), quotation_id uuid not null references public.quotations(id) on delete cascade, position int not null, description text, deliverables text, amount numeric(12,2) not null check (amount >= 0));
create table public.payments (id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete restrict, project_id uuid references public.projects(id) on delete set null, paid_on date not null, amount numeric(12,2) not null check (amount > 0), kind text not null, mode text, reference text, notes text, proof_path text, created_by uuid references auth.users(id), created_at timestamptz not null default now());
create table public.receipts (id uuid primary key default gen_random_uuid(), number text not null unique, payment_id uuid references public.payments(id) on delete set null, client_id uuid references public.clients(id) on delete set null, issued_on date not null, milestone text, balance_due numeric(12,2) not null default 0, status text not null, created_at timestamptz not null default now());
create table public.website_content (key text primary key, draft_value text, published_value text, updated_at timestamptz not null default now(), published_at timestamptz, updated_by uuid references auth.users(id));
create table public.website_sections (id text primary key, visible_draft boolean not null default true, visible_published boolean not null default true);
create table public.media (id uuid primary key default gen_random_uuid(), path text not null unique, alt text, mime_type text, size_bytes int, created_by uuid references auth.users(id), created_at timestamptz not null default now());
create table public.audit_log (id bigint generated always as identity primary key, actor uuid, action text not null, entity text, entity_id text, at timestamptz not null default now());
create table public.document_counters (kind text not null, year int not null, last int not null default 0, primary key (kind, year));
create function public.next_document_number(p_kind text) returns text language plpgsql security definer set search_path = public as $$
declare y int := extract(year from now()); n int;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  if p_kind not in ('QT','INV') then raise exception 'invalid kind'; end if;
  insert into public.document_counters as d (kind, year, last) values (p_kind, y, 1) on conflict (kind, year) do update set last = d.last + 1 returning last into n;
  return 'MBU-' || p_kind || '-' || y || '-' || lpad(n::text, greatest(3, length(n::text)), '0');
end $$;
revoke all on function public.next_document_number(text) from public; grant execute on function public.next_document_number(text) to authenticated;
create trigger t_clients before update on public.clients for each row execute function public.touch_updated_at();
create trigger t_projects before update on public.projects for each row execute function public.touch_updated_at();

-- Row Level Security: deny by default, then grant per role.
do $$ declare t text; begin foreach t in array array['profiles','clients','client_vault','projects','quotations','quotation_items','payments','receipts','website_content','website_sections','media','audit_log','document_counters'] loop execute format('alter table public.%I enable row level security', t); end loop; end $$;
create policy profiles_self on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_owner_write on public.profiles for all using (public.my_role() = 'owner') with check (public.my_role() = 'owner');
do $$ declare t text; begin foreach t in array array['clients','projects','quotations','quotation_items','payments','receipts'] loop
  execute format('create policy %1$s_sel on public.%1$I for select using (public.is_staff())', t);
  execute format('create policy %1$s_ins on public.%1$I for insert with check (public.is_staff())', t);
  execute format('create policy %1$s_upd on public.%1$I for update using (public.is_admin()) with check (public.is_admin())', t);
  execute format('create policy %1$s_del on public.%1$I for delete using (public.is_admin())', t); end loop; end $$;
create policy vault_admin on public.client_vault for all using (public.is_admin()) with check (public.is_admin());
create policy web_sel on public.website_content for select using (public.is_staff()); create policy web_write on public.website_content for all using (public.is_admin()) with check (public.is_admin());
create policy sec_sel on public.website_sections for select using (public.is_staff()); create policy sec_write on public.website_sections for all using (public.is_admin()) with check (public.is_admin());
create policy media_sel on public.media for select using (public.is_staff()); create policy media_write on public.media for all using (public.is_admin()) with check (public.is_admin());
create policy audit_sel on public.audit_log for select using (public.is_admin());
-- Storage buckets: payment proofs are private; media is publicly readable, admin-writable.
insert into storage.buckets (id, name, public) values ('payment-proofs','payment-proofs',false), ('media','media',true) on conflict (id) do nothing;
create policy proofs_sel on storage.objects for select using (bucket_id = 'payment-proofs' and public.is_staff());
create policy proofs_ins on storage.objects for insert with check (bucket_id = 'payment-proofs' and public.is_staff());
create policy proofs_del on storage.objects for delete using (bucket_id = 'payment-proofs' and public.is_admin());
create policy media_read on storage.objects for select using (bucket_id = 'media');
create policy media_ins on storage.objects for insert with check (bucket_id = 'media' and public.is_admin());
create policy media_upd on storage.objects for update using (bucket_id = 'media' and public.is_admin());
create policy media_del on storage.objects for delete using (bucket_id = 'media' and public.is_admin());
-- First owner: after creating the user in Supabase Auth, run:
--   insert into public.profiles (id, full_name, role) values ('<auth-user-uuid>', 'Your Name', 'owner');
