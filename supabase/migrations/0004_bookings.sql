-- Proposed booking schema. Review against the deployed Supabase schema before applying.
-- Uses the existing public.is_admin() helper and profiles role model from migrations 0001-0003.
create table public.booking_settings (
  id integer primary key default 1 check (id = 1),
  timezone text not null default 'Asia/Kolkata',
  slot_minutes integer not null default 30 check (slot_minutes in (15, 30, 45, 60)),
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 120),
  min_notice_hours integer not null default 4 check (min_notice_hours between 0 and 336),
  max_days_ahead integer not null default 60 check (max_days_ahead between 1 and 365)
);

insert into public.booking_settings (id) values (1);

create table public.booking_hours (
  weekday integer primary key check (weekday between 0 and 6),
  enabled boolean not null default true,
  start_time time not null default '10:00',
  end_time time not null default '19:00',
  check (start_time < end_time)
);

insert into public.booking_hours (weekday, enabled)
select weekday, weekday <> 0 from generate_series(0, 6) as days(weekday);

create table public.booking_exceptions (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  start_time time,
  end_time time,
  reason text,
  check ((start_time is null and end_time is null) or (start_time < end_time))
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  manage_token_hash text not null,
  name text not null,
  email text not null,
  company text,
  notes text,
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at > start_at),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  timezone text not null,
  google_event_id text,
  meet_url text,
  created_at timestamptz not null default now()
);

create unique index bookings_one_active_per_start
  on public.bookings (start_at) where status in ('pending', 'confirmed');
create index bookings_start_idx on public.bookings (start_at);

alter table public.booking_settings enable row level security;
alter table public.booking_hours enable row level security;
alter table public.booking_exceptions enable row level security;
alter table public.bookings enable row level security;

-- Public visitors and the browser admin never access these tables directly; the Edge Function
-- uses the service role and enforces owner/admin checks for every /admin route.
create policy booking_settings_admin_read on public.booking_settings
  for select using (public.is_admin());
create policy booking_hours_admin_read on public.booking_hours
  for select using (public.is_admin());
create policy booking_exceptions_admin_read on public.booking_exceptions
  for select using (public.is_admin());
create policy bookings_admin_read on public.bookings
  for select using (public.is_admin());
