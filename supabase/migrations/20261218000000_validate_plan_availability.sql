-- Keep client-side manual assignments available, but require plan links to
-- be created by the server-side review RPC. The trigger is deliberately
-- SECURITY INVOKER so RLS is evaluated in the caller's execution context.
create or replace function private.guard_plan_assignment_link()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if pg_catalog.row_security_active('public.chore_assignments'::regclass) then
    if tg_op = 'INSERT' then
      if new.plan_id is not null then
        raise exception 'Use plan review to create plan assignments' using errcode = '42501';
      end if;
    elsif new.plan_id is distinct from old.plan_id then
      raise exception 'Plan assignment links cannot be changed directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.guard_plan_assignment_link() from public, anon, authenticated;

create trigger guard_plan_assignment_link
before insert or update of plan_id on public.chore_assignments
for each row execute function private.guard_plan_assignment_link();

-- Recheck availability when a human approves a draft, including edits made
-- after generation. The existing review_plan RPC still controls who may approve.
create or replace function private.validate_plan_availability()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Serialize approvals for this household and lock the draft's assignments.
  perform 1 from public.households where id = new.household_id for update;
  perform 1 from public.plan_assignments where plan_id = new.id for update;

  if not exists (select 1 from public.plan_assignments where plan_id = new.id) then
    raise exception 'A plan must contain at least one assignment' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.plan_assignments pa
    where pa.plan_id = new.id
      and (pa.household_id <> new.household_id
        or pa.due_date not between new.week_start and new.week_end
        or not private.is_active_household_member(new.household_id, pa.assignee_id)
        or not exists (select 1 from public.chores c where c.id = pa.chore_id and c.household_id = new.household_id and c.active))
  ) then
    raise exception 'Every assignment must use an active household member and chore within the plan dates' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.plan_assignments pa
    join public.chore_assignments ca on ca.household_id = pa.household_id
      and ca.chore_id = pa.chore_id and ca.due_date = pa.due_date
    where pa.plan_id = new.id and ca.status in ('assigned', 'completed')
  ) then
    raise exception 'A chore is already scheduled for one of these dates' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.availability a
    where a.household_id = new.household_id
      and a.user_id in (select assignee_id from public.plan_assignments where plan_id = new.id)
    group by a.user_id
    having count(distinct a.timezone) > 1
  ) then
    raise exception 'Use one availability timezone per roommate before approving' using errcode = '22023';
  end if;

  -- Match the planner's conservative rule. All work on a date must fit
  -- sequentially in the longest continuous availability window.
  if exists (
    with proposed as (
      select assignee_id, due_date, sum(effort_minutes) as minutes
      from public.plan_assignments where plan_id = new.id
      group by assignee_id, due_date
    ), needed as (
      select p.*,
        p.minutes + coalesce((
          select sum(ca.effort_minutes) from public.chore_assignments ca
          where ca.household_id = new.household_id and ca.assignee_id = p.assignee_id
            and ca.due_date = p.due_date and ca.status in ('assigned', 'completed')
        ), 0) as total
      from proposed p
    )
    select 1 from needed n
    where n.total > coalesce((
      select max(floor(extract(epoch from (upper(w.span) - lower(w.span))) / 60))
      from (
        select unnest(range_agg(tsrange(date '2000-01-02' + a.start_time, date '2000-01-02' + a.end_time, '[)'))) as span
        from public.availability a
        where a.household_id = new.household_id and a.user_id = n.assignee_id
          and a.weekday = extract(dow from n.due_date)::integer
      ) w
    ), 0)
  ) then
    raise exception 'Assignments exceed available time. Update the plan or availability before approving' using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function private.validate_plan_availability() from public, anon, authenticated;

create trigger validate_plan_availability_before_approval
before update of status on public.plans
for each row when (new.status = 'approved' and old.status is distinct from new.status)
execute function private.validate_plan_availability();
