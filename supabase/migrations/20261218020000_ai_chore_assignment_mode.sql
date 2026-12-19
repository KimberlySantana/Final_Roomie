-- Explicit assignment choices. Existing chores retain their legacy scheduling
-- behavior until someone edits their assignment mode.
alter table public.chores
  add column assignment_mode text not null default 'legacy'
    check (assignment_mode in ('legacy', 'manual', 'ai')),
  add column ai_due_date date,
  add column ai_pending boolean not null default false,
  add constraint chores_ai_assignment_fields_check check (
    (assignment_mode = 'ai' and ai_due_date is not null)
    or (assignment_mode <> 'ai' and ai_due_date is null and not ai_pending)
  );

-- Released assignments remain in history and no longer occupy availability.
alter table public.chore_assignments drop constraint chore_assignments_status_check;
alter table public.chore_assignments add constraint chore_assignments_status_check
  check (status in ('assigned', 'completed', 'skipped', 'missed', 'released'));

create function private.guard_released_assignment()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  if pg_catalog.row_security_active('public.chore_assignments'::regclass) then
    if tg_op = 'INSERT' then
      if new.status = 'released' then
        raise exception 'Use the chore assignment mode RPC to release an assignment' using errcode = '42501';
      end if;
    elsif old.status = 'released' then
      raise exception 'Use the chore assignment mode RPC to release an assignment' using errcode = '42501';
    elsif tg_op = 'UPDATE' then
      if new.status = 'released' then
        raise exception 'Use the chore assignment mode RPC to release an assignment' using errcode = '42501';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_released_assignment() from public, anon, authenticated;
create trigger guard_released_assignment before insert or update or delete on public.chore_assignments
for each row execute function private.guard_released_assignment();

-- A client cannot create a Roomie assignment by writing a manual occurrence.
-- Approved plan review and the explicit manual-mode RPC run on the server.
create function private.guard_ai_assignment()
returns trigger language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  if pg_catalog.row_security_active('public.chore_assignments'::regclass) then
    if tg_op = 'UPDATE' then
      if (new.chore_id, new.household_id) is not distinct from
         (old.chore_id, old.household_id) then return new; end if;
    end if;
    if exists (select 1 from public.chores c where c.id = new.chore_id
      and c.household_id = new.household_id and c.assignment_mode = 'ai') then
      raise exception 'Use human plan approval to assign Roomie chores' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_ai_assignment() from public, anon, authenticated;
create trigger guard_ai_assignment before insert or update on public.chore_assignments
for each row execute function private.guard_ai_assignment();

-- Change the mode and release or create the occurrence atomically. Only an
-- active household owner/admin can change shared chore scheduling policy.
create function public.set_chore_assignment_mode(
  target_chore_id uuid, target_assignment_id uuid, requested_mode text,
  target_due_date date, target_assignee_id uuid, target_minutes integer
)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare caller_id uuid := auth.uid(); home_id uuid; current_assignment public.chore_assignments;
begin
  if caller_id is null then raise exception 'Sign in to change chore assignment' using errcode = '28000'; end if;
  select household_id into home_id from public.chores where id = target_chore_id and active;
  if not found or not private.is_household_admin(home_id) then
    raise exception 'Only a household owner or admin can change chore assignment mode' using errcode = '42501';
  end if;
  if requested_mode is null or requested_mode not in ('manual', 'ai') or target_due_date is null
    or target_minutes is null or target_minutes not between 1 and 1440 then
    raise exception 'Choose an assignment mode, due date and valid effort' using errcode = '22023';
  end if;
  -- Match the approval lock order before locking the household.
  perform 1 from public.plans where household_id = home_id and status in ('draft', 'pending_review')
    order by id for update;
  perform 1 from public.households where id = home_id for update;
  perform 1 from public.chores where id = target_chore_id and household_id = home_id and active for update;
  if not found then raise exception 'This chore is no longer active' using errcode = '55000'; end if;
  if target_assignment_id is not null then
    select * into current_assignment from public.chore_assignments
      where id = target_assignment_id and household_id = home_id and chore_id = target_chore_id for update;
    if not found or current_assignment.status not in ('assigned', 'completed') then
      raise exception 'This assignment changed. Refresh the chore board' using errcode = '40001';
    end if;
  end if;

  if requested_mode = 'ai' then
    if target_assignee_id is not null then
      raise exception 'AI assignment cannot include a roommate' using errcode = '22023';
    end if;
    if target_assignment_id is not null then
      if exists (select 1 from public.chores where id = target_chore_id and ai_pending) then
        raise exception 'This chore already has a pending Roomie request' using errcode = '55000';
      end if;
      if current_assignment.status = 'completed' then
        raise exception 'Completed chores cannot be released to Roomie' using errcode = '55000';
      end if;
      update public.chore_assignments set status = 'released' where id = target_assignment_id;
    end if;
    if exists (select 1 from public.chore_assignments where household_id = home_id and chore_id = target_chore_id
      and due_date = target_due_date and status in ('assigned', 'completed')) then
      raise exception 'This chore is already assigned on that date' using errcode = '22023';
    end if;
    update public.chores set assignment_mode = 'ai', ai_due_date = target_due_date, ai_pending = true
      where id = target_chore_id;
  else
    if target_assignee_id is null or not private.is_active_household_member(home_id, target_assignee_id) then
      raise exception 'Choose an active household roommate' using errcode = '22023';
    end if;
    if exists (select 1 from public.chore_assignments where household_id = home_id and chore_id = target_chore_id
      and due_date = target_due_date and status in ('assigned', 'completed')
      and (target_assignment_id is null or id <> target_assignment_id)) then
      raise exception 'This chore is already assigned on that date' using errcode = '22023';
    end if;
    update public.chores set assignment_mode = 'manual', ai_due_date = null, ai_pending = false
      where id = target_chore_id;
    if target_assignment_id is null then
      insert into public.chore_assignments (household_id, chore_id, assignee_id, due_date, effort_minutes, recorded_by)
        values (home_id, target_chore_id, target_assignee_id, target_due_date, target_minutes, caller_id);
    else
      update public.chore_assignments set assignee_id = target_assignee_id, due_date = target_due_date,
        effort_minutes = target_minutes where id = target_assignment_id;
    end if;
  end if;
end;
$$;
revoke all on function public.set_chore_assignment_mode(uuid, uuid, text, date, uuid, integer) from public, anon;
grant execute on function public.set_chore_assignment_mode(uuid, uuid, text, date, uuid, integer) to authenticated;

-- The pending badge clears only when a human-approved plan creates the
-- requested occurrence. The recurrence anchor remains available to planning.
create function private.complete_ai_chore_request()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if new.plan_id is not null and new.status = 'assigned' then
    update public.chores set ai_pending = false
      where id = new.chore_id and household_id = new.household_id
        and assignment_mode = 'ai' and ai_due_date <= new.due_date and ai_pending;
  end if;
  return new;
end;
$$;
revoke all on function private.complete_ai_chore_request() from public, anon, authenticated;
create trigger complete_ai_chore_request after insert on public.chore_assignments
for each row execute function private.complete_ai_chore_request();

create function private.bump_plans_for_assignment_mode()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if (new.assignment_mode, new.ai_due_date, new.frequency, new.estimated_minutes)
    is distinct from (old.assignment_mode, old.ai_due_date, old.frequency, old.estimated_minutes) then
    update public.plans p set revision = revision + 1, updated_at = now()
    where p.household_id = new.household_id and p.status in ('draft', 'pending_review')
      and exists (select 1 from public.plan_assignments pa where pa.plan_id = p.id and pa.chore_id = new.id);
  end if;
  return new;
end;
$$;
revoke all on function private.bump_plans_for_assignment_mode() from public, anon, authenticated;
create trigger bump_plans_for_assignment_mode after update of assignment_mode, ai_due_date, frequency, estimated_minutes on public.chores
for each row execute function private.bump_plans_for_assignment_mode();

-- Recheck the assignment policy at final approval, including edits made
-- after generation. Legacy chores remain compatible.
create function private.validate_chore_assignment_mode()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1 from public.plan_assignments pa join public.chores c
      on c.id = pa.chore_id and c.household_id = pa.household_id
    where pa.plan_id = new.id and
      (c.assignment_mode = 'manual' or (c.assignment_mode = 'ai' and pa.due_date < c.ai_due_date))
  ) then
    raise exception 'A chore is now manually assigned or is not due yet. Generate a new draft' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_chore_assignment_mode() from public, anon, authenticated;
create trigger validate_chore_assignment_mode_before_approval
before update of status on public.plans for each row
when (new.status = 'approved' and old.status is distinct from new.status)
execute function private.validate_chore_assignment_mode();
