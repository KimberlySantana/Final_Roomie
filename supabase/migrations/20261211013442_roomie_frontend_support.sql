-- Roomie frontend support.
-- Adds what the browser app needs on top of the planning foundation:
--   1. Household invite codes and a narrow join_household RPC so roommates can
--      join an existing household (members only ever see their own household's code).
--   2. A difficulty label on chores (display only; the planner does not read it).
--   3. Assignment-history update rules so an assignee can mark their own chore
--      complete and household admins can manage assignments.
--   4. review_plan now copies an approved plan's assignments into
--      chore_assignments, so approval is the only path from AI draft to real chores.

-- 1. Invite codes ------------------------------------------------------------

alter table public.households
  add column invite_code text not null
    default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

alter table public.households
  add constraint households_invite_code_key unique (invite_code);

create or replace function public.join_household(invite text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_id uuid := auth.uid();
  target_household_id uuid;
begin
  if caller_id is null then
    raise exception 'You must be signed in to join a household' using errcode = '28000';
  end if;

  if invite is null or char_length(btrim(invite)) = 0 or char_length(btrim(invite)) > 40 then
    raise exception 'Enter a valid invite code' using errcode = '22023';
  end if;

  select h.id into target_household_id
  from public.households as h
  where h.invite_code = upper(btrim(invite));

  if target_household_id is null then
    raise exception 'That invite code did not match a household' using errcode = '22023';
  end if;

  insert into public.household_members (household_id, user_id, role, status)
  values (target_household_id, caller_id, 'member', 'active')
  on conflict (household_id, user_id)
    do update set status = 'active'
    where public.household_members.status = 'left';

  return target_household_id;
end;
$$;

revoke all on function public.join_household(text) from anon, public;
grant execute on function public.join_household(text) to authenticated;

-- 2. Chore difficulty --------------------------------------------------------

alter table public.chores
  add column difficulty text not null default 'easy'
    check (difficulty in ('easy', 'medium', 'hard'));

-- 3. Assignment-history update rules ----------------------------------------

create policy "Assignees can update their own assignments"
  on public.chore_assignments for update
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = assignee_id
  )
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = assignee_id
  );

create policy "Household admins can update household assignments"
  on public.chore_assignments for update
  to authenticated
  using (private.is_household_admin(household_id))
  with check (
    private.is_household_admin(household_id)
    and private.is_active_household_member(household_id, assignee_id)
  );

create policy "Household admins can delete household assignments"
  on public.chore_assignments for delete
  to authenticated
  using (private.is_household_admin(household_id));

-- 4. Approval applies the plan ----------------------------------------------

create or replace function public.review_plan(
  target_plan_id uuid,
  requested_decision text,
  review_note text default null
)
returns public.plans
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  caller_id uuid := auth.uid();
  current_plan public.plans;
  reviewed_plan public.plans;
begin
  if caller_id is null then
    raise exception 'You must be signed in to review a plan' using errcode = '28000';
  end if;

  if requested_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected' using errcode = '22023';
  end if;

  if review_note is not null and char_length(review_note) > 2000 then
    raise exception 'Review notes are too long' using errcode = '22023';
  end if;

  select p.*
    into current_plan
  from public.plans as p
  where p.id = target_plan_id
  for update;

  if not found then
    raise exception 'Plan not found' using errcode = '22023';
  end if;

  if not private.is_household_admin(current_plan.household_id) then
    raise exception 'Only a household owner or admin can review this plan' using errcode = '42501';
  end if;

  if current_plan.status not in ('draft', 'pending_review') then
    raise exception 'Only draft or pending-review plans can be reviewed' using errcode = '55000';
  end if;

  update public.plans
  set status = requested_decision,
      reviewed_by = caller_id,
      reviewed_at = timezone('utc', now()),
      review_notes = review_note,
      updated_at = timezone('utc', now())
  where id = target_plan_id
    and status in ('draft', 'pending_review')
  returning * into reviewed_plan;

  if not found then
    raise exception 'The plan changed before it could be reviewed' using errcode = '40001';
  end if;

  -- Only a human approval turns draft assignments into real chore assignments.
  if requested_decision = 'approved' then
    insert into public.chore_assignments
      (household_id, chore_id, assignee_id, plan_id, due_date, status, effort_minutes, recorded_by)
    select pa.household_id, pa.chore_id, pa.assignee_id, pa.plan_id, pa.due_date,
           'assigned', pa.effort_minutes, caller_id
    from public.plan_assignments as pa
    where pa.plan_id = target_plan_id
      and private.is_active_household_member(pa.household_id, pa.assignee_id);
  end if;

  return reviewed_plan;
end;
$$;

revoke all on function public.review_plan(uuid, text, text) from anon, public;
grant execute on function public.review_plan(uuid, text, text) to authenticated;
