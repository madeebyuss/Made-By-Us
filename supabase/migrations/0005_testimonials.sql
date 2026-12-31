create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (length(btrim(customer_name)) between 2 and 120),
  designation_company text check (designation_company is null or length(designation_company) <= 160),
  testimonial_text text not null check (length(btrim(testimonial_text)) between 10 and 2000),
  rating smallint check (rating is null or rating between 1 and 5),
  profile_image_url text check (profile_image_url is null or profile_image_url ~ '^https://[^[:space:]]+$'),
  is_published boolean not null default false,
  display_order integer not null default 0 check (display_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index testimonials_published_order on public.testimonials (display_order, id) where is_published;

alter table public.testimonials enable row level security;
grant select on public.testimonials to anon, authenticated;
grant insert, update, delete on public.testimonials to authenticated;

create policy testimonials_read_published on public.testimonials
  for select using (is_published or public.is_admin());
create policy testimonials_admin_insert on public.testimonials
  for insert with check (public.is_admin());
create policy testimonials_admin_update on public.testimonials
  for update using (public.is_admin()) with check (public.is_admin());
create policy testimonials_admin_delete on public.testimonials
  for delete using (public.is_admin());

create trigger t_testimonials before update on public.testimonials
  for each row execute function public.touch_updated_at();

create trigger audit_testimonials after insert or update or delete on public.testimonials
  for each row execute function public.audit_row();

create or replace function public.save_website_snapshot(
  p_mode text,
  p_values jsonb,
  p_sections jsonb,
  p_published_at timestamptz default null,
  p_testimonials jsonb default '[]'::jsonb
) returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_mode is null or p_mode not in ('draft', 'published') then raise exception 'invalid website snapshot mode'; end if;
  if p_values is null or jsonb_typeof(p_values) <> 'object' or p_values ? '__testimonials_snapshot' then
    raise exception 'invalid website content values';
  end if;
  if p_sections is null or jsonb_typeof(p_sections) <> 'object' then raise exception 'invalid website sections'; end if;
  if exists (select 1 from jsonb_each(p_values) as entry where jsonb_typeof(entry.value) <> 'string') then
    raise exception 'website content values must be strings';
  end if;
  if exists (select 1 from jsonb_each(p_sections) as entry where jsonb_typeof(entry.value) <> 'boolean') then
    raise exception 'website section visibility must be boolean';
  end if;

  if p_mode = 'draft' then
    update public.website_content set draft_value = null, updated_at = now(), updated_by = auth.uid();
    insert into public.website_content (key, draft_value, updated_at, updated_by)
      select entry.key, entry.value #>> '{}', now(), auth.uid()
      from jsonb_each(p_values) as entry
      on conflict (key) do update set
        draft_value = excluded.draft_value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
    update public.website_sections set visible_draft = true;
    insert into public.website_sections (id, visible_draft)
      select entry.key, (entry.value #>> '{}')::boolean from jsonb_each(p_sections) as entry
      on conflict (id) do update set visible_draft = excluded.visible_draft;
  else
    if p_published_at is null or p_testimonials is null or jsonb_typeof(p_testimonials) <> 'array' then
      raise exception 'invalid published website snapshot';
    end if;
    update public.website_content set published_value = null, published_at = p_published_at, updated_at = now(), updated_by = auth.uid();
    insert into public.website_content (key, published_value, published_at, updated_at, updated_by)
      select entry.key, entry.value #>> '{}', p_published_at, now(), auth.uid()
      from jsonb_each(p_values) as entry
      union all
      select '__testimonials_snapshot', p_testimonials::text, p_published_at, now(), auth.uid()
      on conflict (key) do update set
        published_value = excluded.published_value, published_at = excluded.published_at,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by;
    update public.website_sections set visible_published = true;
    insert into public.website_sections (id, visible_published)
      select entry.key, (entry.value #>> '{}')::boolean from jsonb_each(p_sections) as entry
      on conflict (id) do update set visible_published = excluded.visible_published;
  end if;
end
$$;

revoke all on function public.save_website_snapshot(text, jsonb, jsonb, timestamptz, jsonb) from public, anon;
grant execute on function public.save_website_snapshot(text, jsonb, jsonb, timestamptz, jsonb) to authenticated;
