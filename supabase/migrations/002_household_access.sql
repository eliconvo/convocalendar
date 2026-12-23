begin;

create index memberships_by_household on public.memberships(household);
alter policy self on public.memberships using (user_id = (select auth.uid()));
alter policy owner on public.households using (owner_id = (select auth.uid()));
alter policy household_access on public.entries using (
  household in (select m.household from public.memberships m where m.user_id = (select auth.uid()))
  and (kind not in ('medical','bill') or household in (
    select id from public.households where owner_id = (select auth.uid())
  ))
);

-- Only invoker functions should be exposed through PostgREST.
create schema household_private;
revoke all on schema household_private from public, anon;
grant usage on schema household_private to authenticated;
alter function public.start_household(uuid) set schema household_private;
alter function public.new_invite() set schema household_private;

create function public.start_household(code uuid default null) returns uuid
language sql security invoker set search_path = '' as $$
  select household_private.start_household(code)
$$;
create function public.new_invite() returns uuid
language sql security invoker set search_path = '' as $$
  select household_private.new_invite()
$$;
revoke execute on function public.start_household(uuid), public.new_invite() from public, anon;
grant execute on function public.start_household(uuid), public.new_invite() to authenticated;

commit;
