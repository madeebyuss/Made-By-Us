-- Complete the initial schema. Run only after 0001_init.sql and 0002_roles.sql.

alter table public.quotations
  add column if not exists subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  add column if not exists discount numeric(12,2) not null default 0 check (discount >= 0),
  add column if not exists discount_type text not null default 'fixed' check (discount_type in ('fixed','percentage')),
  add column if not exists tax_rate numeric(6,3) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  add column if not exists tax_mode text not null default 'exclusive' check (tax_mode in ('inclusive','exclusive')),
  add column if not exists taxable_amount numeric(12,2) not null default 0 check (taxable_amount >= 0),
  add column if not exists tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  add column if not exists grand_total numeric(12,2) not null default 0 check (grand_total >= 0),
  add column if not exists paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  add column if not exists pending_amount numeric(12,2) not null default 0 check (pending_amount >= 0),
  add column if not exists payment_status text not null default 'Unpaid' check (payment_status in ('Unpaid','Partially paid','Paid'));

alter table public.quotation_items
  add column if not exists quantity numeric(12,3) not null default 1 check (quantity > 0),
  add column if not exists unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  add column if not exists line_total numeric(12,2) not null default 0 check (line_total >= 0);

alter table public.receipts
  add column if not exists subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  add column if not exists discount numeric(12,2) not null default 0 check (discount >= 0),
  add column if not exists discount_type text not null default 'fixed' check (discount_type in ('fixed','percentage')),
  add column if not exists tax_rate numeric(6,3) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  add column if not exists tax_mode text not null default 'exclusive' check (tax_mode in ('inclusive','exclusive')),
  add column if not exists taxable_amount numeric(12,2) not null default 0 check (taxable_amount >= 0),
  add column if not exists tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  add column if not exists grand_total numeric(12,2) not null default 0 check (grand_total >= 0),
  add column if not exists paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  add column if not exists pending_amount numeric(12,2) not null default 0 check (pending_amount >= 0),
  add column if not exists payment_status text not null default 'Unpaid' check (payment_status in ('Unpaid','Partially paid','Paid')),
  add column if not exists items jsonb not null default '[]'::jsonb;

alter table public.media
  add column if not exists usage jsonb not null default '[]'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.advance_payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  project_id uuid references public.projects(id) on delete set null,
  paid_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  mode text not null,
  reference text,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.agency_settings (
  id smallint primary key default 1 check (id = 1),
  email text,
  phone text,
  address text,
  gstin text,
  tax_name text not null default 'GST',
  default_tax_rate numeric(6,3) not null default 0 check (default_tax_rate >= 0 and default_tax_rate <= 100),
  default_tax_mode text not null default 'exclusive' check (default_tax_mode in ('inclusive','exclusive')),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.contact_information (
  id smallint primary key default 1 check (id = 1),
  email text,
  phone text,
  address text,
  business_hours text,
  social_links text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  email text not null check (char_length(email) between 3 and 254),
  company text,
  project_type text not null,
  message text not null check (char_length(trim(message)) between 10 and 5000),
  status text not null default 'new' check (status in ('new','contacted','closed','spam','failed')),
  ip_hash text,
  source text not null default 'website',
  email_status text not null default 'pending' check (email_status in ('pending','sent','failed','not_configured')),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.media_usage (
  id bigint generated always as identity primary key,
  media_id uuid not null references public.media(id) on delete restrict,
  entity_type text not null check (entity_type in ('website_section','project','client','quotation','receipt')),
  entity_id text not null,
  field text not null default 'image',
  created_at timestamptz not null default now(),
  unique(media_id, entity_type, entity_id, field)
);

create table if not exists public.migration_status (
  id smallint primary key default 1 check (id = 1),
  status jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.website_media_slots (
  id text primary key,
  media_id uuid references public.media(id) on delete restrict,
  alt text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create or replace function public.my_role() returns public.app_role language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as
$$ select public.my_role() is not null $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('owner','admin'), false) $$;
create or replace function public.can_manage_finance() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('owner','admin','accountant'), false) $$;
create or replace function public.can_manage_projects() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('owner','admin','project_manager'), false) $$;
create or replace function public.can_manage_content() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('owner','admin'), false) $$;

-- A single locked row serializes owner demotions and deletions across transactions.
create table if not exists public.owner_guard (
  id boolean primary key default true check (id),
  lock_version bigint not null default 0
);
insert into public.owner_guard (id) values (true) on conflict (id) do nothing;
alter table public.owner_guard enable row level security;
revoke all on table public.owner_guard from public, anon, authenticated, service_role;

create or replace function public.prevent_last_owner_removal() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare remaining_owners bigint;
begin
  if old.role <> 'owner' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.role = 'owner' then return new; end if;

  update public.owner_guard set lock_version = lock_version + 1 where id = true;
  if not found then raise exception 'owner guard row is missing'; end if;
  select count(*) into remaining_owners
    from public.profiles where role = 'owner' and id <> old.id;
  if remaining_owners = 0 then
    raise exception 'cannot remove or demote the last Owner profile' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.prevent_last_owner_removal() from public, anon, authenticated, service_role;
drop trigger if exists profiles_last_owner_guard on public.profiles;
create trigger profiles_last_owner_guard
  before update of role or delete on public.profiles
  for each row execute function public.prevent_last_owner_removal();

create index if not exists clients_name_idx on public.clients (lower(name));
create index if not exists projects_client_idx on public.projects (client_id);
create index if not exists projects_status_idx on public.projects (status);
create index if not exists quotations_client_idx on public.quotations (client_id);
create index if not exists quotation_items_quotation_idx on public.quotation_items (quotation_id, position);
create index if not exists payments_client_idx on public.payments (client_id, paid_on desc);
create index if not exists payments_project_idx on public.payments (project_id);
create index if not exists receipts_client_idx on public.receipts (client_id);
create index if not exists advance_client_idx on public.advance_payments (client_id, paid_on desc);
create index if not exists contact_submissions_created_idx on public.contact_submissions (created_at desc);
create index if not exists media_usage_media_idx on public.media_usage (media_id);

drop trigger if exists t_advance on public.advance_payments;
drop trigger if exists t_agency on public.agency_settings;
drop trigger if exists t_contact_info on public.contact_information;
drop trigger if exists t_contact_submissions on public.contact_submissions;
drop trigger if exists t_media on public.media;
drop trigger if exists t_slots on public.website_media_slots;

create trigger t_advance before update on public.advance_payments for each row execute function public.touch_updated_at();
create trigger t_agency before update on public.agency_settings for each row execute function public.touch_updated_at();
create trigger t_contact_info before update on public.contact_information for each row execute function public.touch_updated_at();
create trigger t_contact_submissions before update on public.contact_submissions for each row execute function public.touch_updated_at();
create trigger t_media before update on public.media for each row execute function public.touch_updated_at();
create trigger t_slots before update on public.website_media_slots for each row execute function public.touch_updated_at();

create or replace function public.audit_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log(actor, action, entity, entity_id)
  values (auth.uid(), lower(tg_op), tg_table_name,
    coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'client_id', to_jsonb(new)->>'key',
             to_jsonb(old)->>'id', to_jsonb(old)->>'client_id', to_jsonb(old)->>'key'));
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','clients','client_vault','projects','quotations','quotation_items','payments','receipts','advance_payments','agency_settings','contact_information','contact_submissions','website_content','website_sections','media','media_usage','website_media_slots'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- RLS: role-specific permissions. All policies are deny-by-default.
do $$ declare t text; begin
  foreach t in array array['advance_payments','agency_settings','contact_information','contact_submissions','media_usage','migration_status','website_media_slots'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

drop policy if exists clients_sel on public.clients; drop policy if exists clients_ins on public.clients; drop policy if exists clients_upd on public.clients; drop policy if exists clients_del on public.clients;
create policy clients_sel on public.clients for select using (public.is_staff());
create policy clients_ins on public.clients for insert with check (public.is_staff());
create policy clients_upd on public.clients for update using (public.is_admin()) with check (public.is_admin());
create policy clients_del on public.clients for delete using (public.is_admin());
revoke update on table public.clients from public, anon, authenticated;

create or replace function public.update_client_fields(p_client_id uuid, p_updates jsonb)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  role_name public.app_role := public.my_role();
  allowed_columns text[];
  field_name text;
  affected_rows integer;
begin
  if role_name is null or role_name not in ('owner', 'admin', 'accountant', 'project_manager') then
    raise exception 'not allowed to update clients';
  end if;
  if p_updates is null or jsonb_typeof(p_updates) <> 'object' or p_updates = '{}'::jsonb then
    raise exception 'client updates must be a non-empty object';
  end if;
  if role_name in ('owner', 'admin') then
    allowed_columns := array['name','contact_person','phone','project_type','lead_source','contacted_on','demo_on','handover_on','total_cost','amc_status','amc_renewal'];
  elsif role_name = 'accountant' then
    allowed_columns := array['total_cost','amc_status','amc_renewal'];
  elsif role_name = 'project_manager' then
    allowed_columns := array['name','contact_person','phone','project_type','lead_source','contacted_on','demo_on','handover_on'];
  else
    raise exception 'not allowed to update clients';
  end if;
  for field_name in select jsonb_object_keys(p_updates) loop
    if not field_name = any(allowed_columns) then
      raise exception 'not allowed to update client column %', field_name;
    end if;
  end loop;
  if p_updates ? 'name' and coalesce(btrim(p_updates->>'name'), '') = '' then
    raise exception 'client name is required';
  end if;

  if role_name in ('owner', 'admin') then
    update public.clients set
      name = case when p_updates ? 'name' then p_updates->>'name' else name end,
      contact_person = case when p_updates ? 'contact_person' then p_updates->>'contact_person' else contact_person end,
      phone = case when p_updates ? 'phone' then p_updates->>'phone' else phone end,
      project_type = case when p_updates ? 'project_type' then p_updates->>'project_type' else project_type end,
      lead_source = case when p_updates ? 'lead_source' then p_updates->>'lead_source' else lead_source end,
      contacted_on = case when p_updates ? 'contacted_on' then (p_updates->>'contacted_on')::date else contacted_on end,
      demo_on = case when p_updates ? 'demo_on' then (p_updates->>'demo_on')::date else demo_on end,
      handover_on = case when p_updates ? 'handover_on' then (p_updates->>'handover_on')::date else handover_on end,
      total_cost = case when p_updates ? 'total_cost' then (p_updates->>'total_cost')::numeric else total_cost end,
      amc_status = case when p_updates ? 'amc_status' then p_updates->>'amc_status' else amc_status end,
      amc_renewal = case when p_updates ? 'amc_renewal' then (p_updates->>'amc_renewal')::date else amc_renewal end
    where id = p_client_id;
  elsif role_name = 'accountant' then
    update public.clients set
      total_cost = case when p_updates ? 'total_cost' then (p_updates->>'total_cost')::numeric else total_cost end,
      amc_status = case when p_updates ? 'amc_status' then p_updates->>'amc_status' else amc_status end,
      amc_renewal = case when p_updates ? 'amc_renewal' then (p_updates->>'amc_renewal')::date else amc_renewal end
    where id = p_client_id;
  else
    update public.clients set
      name = case when p_updates ? 'name' then p_updates->>'name' else name end,
      contact_person = case when p_updates ? 'contact_person' then p_updates->>'contact_person' else contact_person end,
      phone = case when p_updates ? 'phone' then p_updates->>'phone' else phone end,
      project_type = case when p_updates ? 'project_type' then p_updates->>'project_type' else project_type end,
      lead_source = case when p_updates ? 'lead_source' then p_updates->>'lead_source' else lead_source end,
      contacted_on = case when p_updates ? 'contacted_on' then (p_updates->>'contacted_on')::date else contacted_on end,
      demo_on = case when p_updates ? 'demo_on' then (p_updates->>'demo_on')::date else demo_on end,
      handover_on = case when p_updates ? 'handover_on' then (p_updates->>'handover_on')::date else handover_on end
    where id = p_client_id;
  end if;
  get diagnostics affected_rows = row_count;
  if affected_rows = 0 then raise exception 'client not found'; end if;
end $$;
revoke all on function public.update_client_fields(uuid, jsonb) from public, anon;
grant execute on function public.update_client_fields(uuid, jsonb) to authenticated;

drop policy if exists projects_sel on public.projects; drop policy if exists projects_ins on public.projects; drop policy if exists projects_upd on public.projects; drop policy if exists projects_del on public.projects;
create policy projects_sel on public.projects for select using (public.is_staff());
create policy projects_ins on public.projects for insert with check (public.is_admin() or public.can_manage_projects());
create policy projects_upd on public.projects for update using (public.is_admin() or public.can_manage_projects()) with check (public.is_admin() or public.can_manage_projects());
create policy projects_del on public.projects for delete using (public.is_admin());

drop policy if exists quotations_sel on public.quotations; drop policy if exists quotations_ins on public.quotations; drop policy if exists quotations_upd on public.quotations; drop policy if exists quotations_del on public.quotations;
drop policy if exists quotation_items_sel on public.quotation_items; drop policy if exists quotation_items_ins on public.quotation_items; drop policy if exists quotation_items_upd on public.quotation_items; drop policy if exists quotation_items_del on public.quotation_items;
create policy quotations_sel on public.quotations for select using (public.is_staff());
create policy quotations_ins on public.quotations for insert with check (public.is_admin() or public.can_manage_finance());
create policy quotations_upd on public.quotations for update using (public.is_admin() or public.can_manage_finance()) with check (public.is_admin() or public.can_manage_finance());
create policy quotations_del on public.quotations for delete using (public.is_admin());
create policy quotation_items_sel on public.quotation_items for select using (public.is_staff());
create policy quotation_items_ins on public.quotation_items for insert with check (public.is_admin() or public.can_manage_finance());
create policy quotation_items_upd on public.quotation_items for update using (public.is_admin() or public.can_manage_finance()) with check (public.is_admin() or public.can_manage_finance());
create policy quotation_items_del on public.quotation_items for delete using (public.is_admin() or public.can_manage_finance());

-- Invoker rights preserve table grants and RLS; any raised error rolls back this entire RPC statement.
create or replace function public.save_quotation_with_items(p_quotation jsonb, p_items jsonb)
returns uuid language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  role_name public.app_role := public.my_role();
  v_quotation_id uuid;
  item jsonb;
  field_name text;
  item_position integer := 0;
  item_amount numeric;
begin
  if role_name is null or role_name not in ('owner', 'admin', 'accountant') then
    raise exception 'not allowed to save quotations' using errcode = '42501';
  end if;
  if p_quotation is null or jsonb_typeof(p_quotation) is distinct from 'object' then
    raise exception 'quotation must be an object';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'quotation items must be an array';
  end if;

  for field_name in select jsonb_object_keys(p_quotation) loop
    if not field_name = any(array[
      'id','number','client_id','issued_on','valid_until','title','total',
      'timeline','domain_notes','terms','status','subtotal','discount','discount_type',
      'tax_rate','tax_mode','taxable_amount','tax_amount','grand_total',
      'paid_amount','pending_amount','payment_status'
    ]) then
      raise exception 'not allowed to set quotation field %', field_name;
    end if;
  end loop;

  insert into public.quotations (
    id, number, client_id, issued_on, valid_until, title, total,
    timeline, domain_notes, terms, status,
    subtotal, discount, discount_type, tax_rate, tax_mode,
    taxable_amount, tax_amount, grand_total, paid_amount,
    pending_amount, payment_status
  ) values (
    coalesce(nullif(p_quotation->>'id', '')::uuid, gen_random_uuid()),
    p_quotation->>'number',
    nullif(p_quotation->>'client_id', '')::uuid,
    (p_quotation->>'issued_on')::date,
    nullif(p_quotation->>'valid_until', '')::date,
    p_quotation->>'title',
    (p_quotation->>'total')::numeric,
    p_quotation->>'timeline',
    p_quotation->>'domain_notes',
    p_quotation->'terms',
    coalesce(p_quotation->>'status', 'Issued'),
    coalesce(nullif(p_quotation->>'subtotal', '')::numeric, 0),
    coalesce(nullif(p_quotation->>'discount', '')::numeric, 0),
    coalesce(p_quotation->>'discount_type', 'fixed'),
    coalesce(nullif(p_quotation->>'tax_rate', '')::numeric, 0),
    coalesce(p_quotation->>'tax_mode', 'exclusive'),
    coalesce(nullif(p_quotation->>'taxable_amount', '')::numeric, 0),
    coalesce(nullif(p_quotation->>'tax_amount', '')::numeric, 0),
    coalesce(nullif(p_quotation->>'grand_total', '')::numeric, 0),
    coalesce(nullif(p_quotation->>'paid_amount', '')::numeric, 0),
    coalesce(nullif(p_quotation->>'pending_amount', '')::numeric, 0),
    coalesce(p_quotation->>'payment_status', 'Unpaid')
  )
  on conflict (id) do update set
    number = excluded.number,
    client_id = excluded.client_id,
    issued_on = excluded.issued_on,
    valid_until = excluded.valid_until,
    title = excluded.title,
    total = excluded.total,
    timeline = excluded.timeline,
    domain_notes = excluded.domain_notes,
    terms = excluded.terms,
    status = excluded.status,
    subtotal = excluded.subtotal,
    discount = excluded.discount,
    discount_type = excluded.discount_type,
    tax_rate = excluded.tax_rate,
    tax_mode = excluded.tax_mode,
    taxable_amount = excluded.taxable_amount,
    tax_amount = excluded.tax_amount,
    grand_total = excluded.grand_total,
    paid_amount = excluded.paid_amount,
    pending_amount = excluded.pending_amount,
    payment_status = excluded.payment_status
  returning id into v_quotation_id;

  delete from public.quotation_items where quotation_id = v_quotation_id;
  for item in select value from jsonb_array_elements(p_items) as items(value) loop
    if jsonb_typeof(item) is distinct from 'object' then
      raise exception 'each quotation item must be an object';
    end if;
    for field_name in select jsonb_object_keys(item) loop
      if not field_name = any(array[
        'description','deliverables','quantity','unit_price','amount','line_total'
      ]) then
        raise exception 'not allowed to set quotation item field %', field_name;
      end if;
    end loop;

    item_position := item_position + 1;
    item_amount := coalesce(
      nullif(item->>'line_total', '')::numeric,
      nullif(item->>'amount', '')::numeric,
      0
    );
    insert into public.quotation_items (
      quotation_id, position, description, deliverables, quantity, unit_price, amount, line_total
    ) values (
      v_quotation_id,
      item_position,
      item->>'description',
      item->>'deliverables',
      coalesce(nullif(item->>'quantity', '')::numeric, 1),
      coalesce(nullif(item->>'unit_price', '')::numeric, 0),
      item_amount,
      item_amount
    );
  end loop;
  return v_quotation_id;
end $$;
revoke all on function public.save_quotation_with_items(jsonb, jsonb) from public, anon;
grant execute on function public.save_quotation_with_items(jsonb, jsonb) to authenticated;

drop policy if exists payments_sel on public.payments; drop policy if exists payments_ins on public.payments; drop policy if exists payments_upd on public.payments; drop policy if exists payments_del on public.payments;
drop policy if exists receipts_sel on public.receipts; drop policy if exists receipts_ins on public.receipts; drop policy if exists receipts_upd on public.receipts; drop policy if exists receipts_del on public.receipts;
create policy payments_sel on public.payments for select using (public.is_admin() or public.can_manage_finance());
create policy payments_ins on public.payments for insert with check (public.is_admin() or public.can_manage_finance());
create policy payments_upd on public.payments for update using (public.is_admin() or public.can_manage_finance()) with check (public.is_admin() or public.can_manage_finance());
create policy payments_del on public.payments for delete using (public.is_admin());
create policy receipts_sel on public.receipts for select using (public.is_admin() or public.can_manage_finance());
create policy receipts_ins on public.receipts for insert with check (public.is_admin() or public.can_manage_finance());
create policy receipts_upd on public.receipts for update using (public.is_admin() or public.can_manage_finance()) with check (public.is_admin() or public.can_manage_finance());
create policy receipts_del on public.receipts for delete using (public.is_admin());

create policy advance_sel on public.advance_payments for select using (public.is_admin() or public.can_manage_finance());
create policy advance_ins on public.advance_payments for insert with check (public.is_admin() or public.can_manage_finance());
create policy advance_upd on public.advance_payments for update using (public.is_admin() or public.can_manage_finance()) with check (public.is_admin() or public.can_manage_finance());
create policy advance_del on public.advance_payments for delete using (public.is_admin());

create policy agency_sel on public.agency_settings for select using (public.is_staff());
create policy agency_write on public.agency_settings for all using (public.is_admin()) with check (public.is_admin());
create policy contact_info_sel on public.contact_information for select using (public.is_staff());
create policy contact_info_write on public.contact_information for all using (public.can_manage_content()) with check (public.can_manage_content());
create policy contact_submissions_sel on public.contact_submissions for select using (public.is_admin() or public.can_manage_finance());
create policy contact_submissions_upd on public.contact_submissions for update using (public.is_admin() or public.can_manage_finance()) with check (public.is_admin() or public.can_manage_finance());

create policy media_usage_sel on public.media_usage for select using (public.is_staff());
create policy media_usage_write on public.media_usage for all using (public.can_manage_content()) with check (public.can_manage_content());
create policy migration_sel on public.migration_status for select using (public.is_staff());
create policy migration_write on public.migration_status for all using (public.is_admin()) with check (public.is_admin());
create policy slots_sel on public.website_media_slots for select using (public.is_staff());
create policy slots_write on public.website_media_slots for all using (public.can_manage_content()) with check (public.can_manage_content());

create or replace function public.replace_website_media_slots(p_slots jsonb)
returns void language plpgsql set search_path = pg_catalog, public as $$
begin
  if p_slots is null or jsonb_typeof(p_slots) <> 'array' then
    raise exception 'website media slots must be an array';
  end if;
  delete from public.website_media_slots;
  insert into public.website_media_slots (id, media_id, alt, updated_by)
    select id, media_id, alt, auth.uid()
    from jsonb_to_recordset(p_slots) as slot(id text, media_id uuid, alt text);
end $$;
revoke all on function public.replace_website_media_slots(jsonb) from public, anon;
grant execute on function public.replace_website_media_slots(jsonb) to authenticated;

drop policy if exists media_sel on public.media; drop policy if exists media_write on public.media;
create policy media_sel on public.media for select using (public.is_staff());
create policy media_write on public.media for all using (public.can_manage_content()) with check (public.can_manage_content());

-- Prevent deleting media that is referenced by a website slot, usage row, or legacy usage metadata.
create or replace function public.prevent_in_use_media_delete() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.media_usage where media_id = old.id)
     or exists (select 1 from public.website_media_slots where media_id = old.id)
     or coalesce(old.usage, '[]'::jsonb) not in ('[]'::jsonb, 'null'::jsonb) then
    raise exception 'media is currently in use';
  end if;
  return old;
end $$;
drop trigger if exists media_in_use_delete on public.media;
create trigger media_in_use_delete before delete on public.media for each row execute function public.prevent_in_use_media_delete();

-- Storage: private payment proofs, public media reads, role-controlled writes.
drop policy if exists proofs_sel on storage.objects;
create policy proofs_sel on storage.objects for select using (bucket_id = 'payment-proofs' and (public.is_admin() or public.can_manage_finance()));
drop policy if exists proofs_ins on storage.objects;
create policy proofs_ins on storage.objects for insert with check (bucket_id = 'payment-proofs' and (public.is_admin() or public.can_manage_finance()));
drop policy if exists proofs_del on storage.objects;
create policy proofs_del on storage.objects for delete using (
  bucket_id = 'payment-proofs'
  and (public.is_admin() or public.can_manage_finance())
  and not exists (
    select 1 from public.payments as p
    where p.proof_path = storage.objects.name
  )
);
drop policy if exists media_ins on storage.objects; drop policy if exists media_upd on storage.objects; drop policy if exists media_del on storage.objects;
create policy media_ins on storage.objects for insert with check (bucket_id = 'media' and public.can_manage_content());
create policy media_upd on storage.objects for update using (bucket_id = 'media' and public.can_manage_content());
create policy media_del on storage.objects for delete using (
  bucket_id = 'media'
  and public.can_manage_content()
  and not exists (
    select 1 from public.media as m
    where m.path = storage.objects.name
  )
  and not exists (
    select 1
    from public.website_media_slots as s
    join public.media as m on m.id = s.media_id
    where m.path = storage.objects.name
  )
  and not exists (
    select 1
    from public.media_usage as u
    join public.media as m on m.id = u.media_id
    where m.path = storage.objects.name
  )
);
