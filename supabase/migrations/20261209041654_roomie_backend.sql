-- Roomie backend foundation
-- This migration creates only the identity and household core.

create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  timezone text not null default 'UTC',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  status text not null default 'active' check (status in ('active', 'pending', 'left')),
  joined_at timestamptz not null default timezone('utc', now()),
  unique (household_id, user_id)
);

-- This helper reads membership as the function owner, avoiding recursive RLS
-- checks when a policy on household_members needs to ask whether a user is a
-- member. It still binds the check to the caller's auth.uid().
create or replace function private.is_household_member(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.household_members as hm
      where hm.household_id = target_household_id
        and hm.user_id = auth.uid()
        and hm.status = 'active'
    );
$$;

-- Create a profile automatically after email/password sign-up. The metadata
-- is used only as a display label, never as an authorization claim.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure private.handle_new_user();

-- Atomic household creation: the signed-in caller becomes the owner.
create or replace function public.create_household(household_name text)
returns public.households
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_id uuid := auth.uid();
  new_household public.households;
begin
  if caller_id is null then
    raise exception 'You must be signed in to create a household' using errcode = '28000';
  end if;

  if household_name is null or char_length(btrim(household_name)) = 0 then
    raise exception 'Household name cannot be empty' using errcode = '22023';
  end if;

  insert into public.households (name, created_by)
  values (btrim(household_name), caller_id)
  returning * into new_household;

  insert into public.household_members (household_id, user_id, role, status)
  values (new_household.id, caller_id, 'owner', 'active');

  return new_household;
end;
$$;

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;

create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "Users can create their own profile"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Members can view their households"
  on public.households for select
  to authenticated
  using (private.is_household_member(id));

create policy "Members can view household membership"
  on public.household_members for select
  to authenticated
  using (private.is_household_member(household_id));

-- The project disables automatic Data API grants for new tables. Keep access
-- explicit: no anon grants for private household data, authenticated users can
-- read their authorized rows, and only the RPC creates households/memberships.
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.households, public.household_members to authenticated;
grant execute on function public.create_household(text) to authenticated;

-- Server-side code may need to inspect the foundation later. This role must
-- never be used in the browser or committed to frontend environment files.
grant select, insert, update, delete on public.profiles, public.households, public.household_members to service_role;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on function private.is_household_member(uuid) from public;
grant execute on function private.is_household_member(uuid) to authenticated;
revoke all on function private.handle_new_user() from public;
revoke all on function public.create_household(text) from anon, public;
grant execute on function public.create_household(text) to authenticated;
