alter table public.contact_submissions
  add column if not exists phone text;

grant update (status) on table public.website_requests to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'website_requests'
      and policyname = 'Admins can update website request status'
  ) then
    create policy "Admins can update website request status"
      on public.website_requests
      for update
      to authenticated
      using (
        exists (
          select 1
          from public.profiles p
          where p.id = auth.uid()
            and p.role in ('owner', 'admin')
        )
      )
      with check (
        exists (
          select 1
          from public.profiles p
          where p.id = auth.uid()
            and p.role in ('owner', 'admin')
        )
      );
  end if;
end
$$;
