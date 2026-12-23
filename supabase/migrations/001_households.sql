begin;
create table public.households (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users(id),
 invite uuid unique, expires timestamptz
);
create table public.memberships (
 user_id uuid primary key references auth.users(id) on delete cascade,
 household uuid not null references public.households(id) on delete cascade
);
create table public.entries (
 household uuid not null references public.households(id) on delete cascade,
 kind text not null check(kind in ('event','profile','album','item','message','medical','bill')),
 id text not null check(length(id) between 1 and 180),
 body jsonb not null check(jsonb_typeof(body)='object' and body->>'id' is not null and body->>'id'=id and not body ? 'decryptedDetails'),
 created_at timestamptz not null default now(),
 primary key(household,kind,id),
 check(kind <> 'medical' or coalesce(body->>'encryptedPayload','') like 'HL-AESGCM-V1:%')
);
alter table public.memberships enable row level security;
alter table public.households enable row level security;
alter table public.entries enable row level security;
revoke all on public.households,public.memberships,public.entries from public,anon,authenticated;
grant select on public.households,public.memberships to authenticated;
grant select,insert,update(body),delete on public.entries to authenticated;
create policy self on public.memberships for select to authenticated using(user_id=auth.uid());
create policy owner on public.households for select to authenticated using(owner_id=auth.uid());
create policy household_access on public.entries for all to authenticated using(
 household in (select m.household from public.memberships m where m.user_id=auth.uid())
 and (kind not in ('medical','bill') or household in (select id from public.households where owner_id=auth.uid()))
);
create function public.start_household(code uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare h uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if code is null then
  insert into public.households(owner_id) values(auth.uid()) returning id into h;
 else
  update public.households set invite=null,expires=null where invite=code and expires>now() returning id into h;
  if h is null then raise exception 'Invitation expired or invalid'; end if;
 end if;
 insert into public.memberships values(auth.uid(),h);
 return h;
end $$;
create function public.new_invite() returns uuid language sql security definer set search_path='' as $$
 update public.households set invite=gen_random_uuid(),expires=now()+interval '24 hours'
 where owner_id=auth.uid() returning invite
$$;
revoke execute on function public.start_household(uuid), public.new_invite() from public,anon;
grant execute on function public.start_household(uuid), public.new_invite() to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('family-media','family-media',false,26214400,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
create policy family_read on storage.objects for select to authenticated using(
 bucket_id='family-media' and split_part(name,'/',1) in (select household::text from public.memberships where user_id=auth.uid()));
create policy family_upload on storage.objects for insert to authenticated with check(
 bucket_id='family-media' and split_part(name,'/',1) in (select household::text from public.memberships where user_id=auth.uid()));
commit;
