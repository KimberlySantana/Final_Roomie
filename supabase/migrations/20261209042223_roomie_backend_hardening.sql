-- Roomie backend hardening
-- Keep private household data out of the anonymous Data API role and make the
-- public RPC run with the caller's RLS permissions.

create or replace function private.is_household_creator(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.households as h
      where h.id = target_household_id
        and h.created_by = auth.uid()
    );
$$;

grant execute on function private.is_household_creator(uuid) to authenticated;

create policy "Signed-in users can create households"
  on public.households for insert
  to authenticated
  with check ((select auth.uid()) = created_by);

create policy "Creators can become household owners"
  on public.household_members for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and role = 'owner'
    and status = 'active'
    and private.is_household_creator(household_id)
  );

create or replace function public.create_household(household_name text)
returns public.households
language plpgsql
security invoker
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

  new_household.id := gen_random_uuid();

  insert into public.households (id, name, created_by)
  values (new_household.id, btrim(household_name), caller_id);

  insert into public.household_members (household_id, user_id, role, status)
  values (new_household.id, caller_id, 'owner', 'active');

  select * into new_household
  from public.households
  where id = new_household.id;

  return new_household;
end;
$$;

-- This project uses opt-in Data API exposure. Add only the authenticated
-- privileges needed by the client; no anonymous policy or function grant is
-- added for private household data.
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select on table public.households, public.household_members to authenticated;
grant insert on table public.households, public.household_members to authenticated;
grant execute on function public.create_household(text) to authenticated;

grant select, insert, update, delete on table public.profiles, public.households, public.household_members to service_role;

grant execute on function public.create_household(text) to authenticated;
