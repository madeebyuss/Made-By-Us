create table if not exists public.website_requests (
  id uuid primary key default gen_random_uuid(),
  request_type text not null check (request_type in ('callback', 'inquiry')),
  name text not null,
  email text,
  phone text,
  company text,
  message text,
  preferred_time text,
  status text not null default 'new'
    check (status in ('new', 'in_progress', 'completed')),
  created_at timestamptz not null default now()
);

create index website_requests_created_at_idx
  on public.website_requests (created_at desc);

alter table public.website_requests enable row level security;

create policy "Admins can view website requests"
on public.website_requests
for select
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('owner', 'admin')
  )
);

grant select on public.website_requests to authenticated;