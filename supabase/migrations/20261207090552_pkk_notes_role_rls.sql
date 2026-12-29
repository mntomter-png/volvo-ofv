-- PKK-notater var RLS-eid per bruker for alle innloggede.
-- Appen (ROLE_PAGES / assertPageAccess("pkk")) tillater bare pkk/leder/super.
-- Speil det i policies. contact_email er PII.

drop policy if exists "Users can view their own PKK notes" on public.pkk_customer_notes;
drop policy if exists "Users can create their own PKK notes" on public.pkk_customer_notes;
drop policy if exists "Users can update their own PKK notes" on public.pkk_customer_notes;
drop policy if exists "Users can delete their own PKK notes" on public.pkk_customer_notes;

create policy "PKK roles read own notes"
  on public.pkk_customer_notes
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.jwt_app_role()) in ('pkk', 'leder', 'super')
  );

create policy "PKK roles insert own notes"
  on public.pkk_customer_notes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.jwt_app_role()) in ('pkk', 'leder', 'super')
  );

create policy "PKK roles update own notes"
  on public.pkk_customer_notes
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.jwt_app_role()) in ('pkk', 'leder', 'super')
  )
  with check (
    (select auth.uid()) = user_id
    and (select public.jwt_app_role()) in ('pkk', 'leder', 'super')
  );

create policy "PKK roles delete own notes"
  on public.pkk_customer_notes
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and (select public.jwt_app_role()) in ('pkk', 'leder', 'super')
  );

do $$
begin
  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'pkk_customer_notes'
      and qual = 'true'
  ) then
    raise exception 'pkk_customer_notes har fortsatt using (true)';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'pkk_customer_notes'
      and policyname = 'PKK roles read own notes'
      and cmd = 'SELECT'
      and qual like '%jwt_app_role%'
      and qual like '%pkk%'
  ) then
    raise exception 'PKK roles read own notes mangler eller speiler ikke pkk/leder/super';
  end if;
end $$;
