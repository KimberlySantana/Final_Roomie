-- Advisory household voting and assignment fairness history.
-- Existing plans and assignments retain their data. Unknown historical
-- difficulty and preference snapshots remain NULL.
alter table public.plans add column revision bigint not null default 1 check (revision > 0);

create table public.plan_votes (
  plan_id uuid not null,
  household_id uuid not null,
  revision bigint not null check (revision > 0),
  voter_id uuid not null,
  vote text not null check (vote in ('approve', 'request_changes')),
  feedback text check (char_length(feedback) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (plan_id, revision, voter_id),
  foreign key (plan_id, household_id) references public.plans(id, household_id) on delete restrict,
  foreign key (household_id, voter_id) references public.household_members(household_id, user_id) on delete restrict
);

alter table public.plan_votes enable row level security;
revoke all on public.plan_votes from public, anon, authenticated;
grant select on public.plan_votes to authenticated;
grant all on public.plan_votes to service_role;
create policy "Members view current household plan votes" on public.plan_votes for select to authenticated
using (
  private.is_household_member(household_id)
  and exists (select 1 from public.plans p where p.id = plan_id and p.household_id = plan_votes.household_id
    and p.revision = plan_votes.revision)
);

-- Every meaningful draft edit invalidates votes for the previous revision.
create function private.bump_plan_assignment_revision()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare target_id uuid; target_household uuid;
begin
  if tg_op = 'UPDATE' then
    if new.plan_id is distinct from old.plan_id or new.household_id is distinct from old.household_id then
      raise exception 'A plan assignment cannot move to another plan' using errcode = '22023';
    end if;
    if (new.chore_id, new.assignee_id, new.due_date, new.effort_minutes, new.rationale)
      is not distinct from (old.chore_id, old.assignee_id, old.due_date, old.effort_minutes, old.rationale) then
      return new;
    end if;
  end if;
  if tg_op = 'DELETE' then target_id := old.plan_id; target_household := old.household_id;
  else target_id := new.plan_id; target_household := new.household_id; end if;
  update public.plans set revision = revision + 1, updated_at = now()
    where id = target_id and household_id = target_household and status in ('draft', 'pending_review');
  if not found then raise exception 'Only draft plans can be revised' using errcode = '55000'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.bump_plan_assignment_revision() from public, anon, authenticated;
create trigger bump_plan_assignment_revision after insert or update or delete on public.plan_assignments
for each row execute function private.bump_plan_assignment_revision();

create function private.bump_plan_window_revision()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if (new.week_start, new.week_end) is distinct from (old.week_start, old.week_end) then
    if old.status not in ('draft', 'pending_review') then
      raise exception 'Only draft plans can be revised' using errcode = '55000';
    end if;
    new.revision := old.revision + 1;
  end if;
  return new;
end;
$$;
revoke all on function private.bump_plan_window_revision() from public, anon, authenticated;
create trigger bump_plan_window_revision before update of week_start, week_end on public.plans
for each row execute function private.bump_plan_window_revision();

-- Chore details are shown in the proposal. Changes to those details also
-- invalidate votes on affected drafts.
create function private.bump_plans_for_chore_change()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if (new.name, new.description, new.difficulty, new.active)
    is distinct from (old.name, old.description, old.difficulty, old.active) then
    update public.plans p set revision = revision + 1, updated_at = now()
    where p.household_id = new.household_id and p.status in ('draft', 'pending_review')
      and exists (select 1 from public.plan_assignments pa where pa.plan_id = p.id and pa.chore_id = new.id);
  end if;
  return new;
end;
$$;
revoke all on function private.bump_plans_for_chore_change() from public, anon, authenticated;
create trigger bump_plans_for_chore_change after update of name, description, difficulty, active on public.chores
for each row execute function private.bump_plans_for_chore_change();

create function public.cast_plan_vote(target_plan_id uuid, expected_revision bigint, requested_vote text, vote_feedback text default null)
returns public.plan_votes language plpgsql security definer set search_path = pg_catalog, public
as $$
declare caller_id uuid := auth.uid(); current_plan public.plans; result public.plan_votes;
begin
  if caller_id is null then raise exception 'Sign in to vote' using errcode = '28000'; end if;
  if requested_vote is null or requested_vote not in ('approve', 'request_changes')
    or char_length(coalesce(vote_feedback, '')) > 1000 then
    raise exception 'Choose a valid vote and keep feedback under 1000 characters' using errcode = '22023';
  end if;
  select * into current_plan from public.plans where id = target_plan_id for update;
  if not found or not private.is_active_household_member(current_plan.household_id, caller_id) then
    raise exception 'Only active members of this household can vote' using errcode = '42501';
  end if;
  if current_plan.status not in ('draft', 'pending_review') then
    raise exception 'Voting is closed for this plan' using errcode = '55000';
  end if;
  if expected_revision is distinct from current_plan.revision then
    raise exception 'This draft changed. Refresh and vote on the latest revision' using errcode = '40001';
  end if;
  insert into public.plan_votes (plan_id, household_id, revision, voter_id, vote, feedback, updated_at)
  values (current_plan.id, current_plan.household_id, current_plan.revision, caller_id, requested_vote,
    nullif(btrim(vote_feedback), ''), now())
  on conflict (plan_id, revision, voter_id) do update
    set vote = excluded.vote, feedback = excluded.feedback, updated_at = excluded.updated_at
  returning * into result;
  return result;
end;
$$;
revoke all on function public.cast_plan_vote(uuid, bigint, text, text) from public, anon;
grant execute on function public.cast_plan_vote(uuid, bigint, text, text) to authenticated;

-- Save all edits together so approval cannot interleave with a partial edit.
create function public.revise_plan_assignments(target_plan_id uuid, expected_revision bigint, changes jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog, public
as $$
declare caller_id uuid := auth.uid(); current_plan public.plans; valid_count integer;
begin
  if caller_id is null then raise exception 'Sign in to edit a plan' using errcode = '28000'; end if;
  select * into current_plan from public.plans where id = target_plan_id for update;
  if not found or not private.is_active_household_member(current_plan.household_id, caller_id)
    or (current_plan.created_by <> caller_id and not private.is_household_admin(current_plan.household_id)) then
    raise exception 'Only the draft creator or a household owner or admin can edit this plan' using errcode = '42501';
  end if;
  if current_plan.status not in ('draft', 'pending_review') then
    raise exception 'Only draft plans can be revised' using errcode = '55000';
  end if;
  if expected_revision is distinct from current_plan.revision then
    raise exception 'This draft changed. Refresh before editing it' using errcode = '40001';
  end if;
  if changes is null or jsonb_typeof(changes) <> 'array' then
    raise exception 'Provide a list of assignment changes' using errcode = '22023';
  end if;
  if jsonb_array_length(changes) not between 1 and 1000 then
    raise exception 'Provide between 1 and 1000 assignment changes' using errcode = '22023';
  end if;
  select count(*) into valid_count
  from jsonb_to_recordset(changes) as change(id uuid, assignee_id uuid, due_date date)
  join public.plan_assignments pa on pa.id = change.id and pa.plan_id = current_plan.id
    and pa.household_id = current_plan.household_id
  where change.due_date between current_plan.week_start and current_plan.week_end
    and private.is_active_household_member(current_plan.household_id, change.assignee_id)
    and exists (select 1 from public.chores c where c.id = pa.chore_id and c.household_id = pa.household_id and c.active);
  if valid_count <> jsonb_array_length(changes) or valid_count <> (
    select count(distinct change.id) from jsonb_to_recordset(changes) as change(id uuid)
  ) then
    raise exception 'Each change must use a unique draft assignment, active roommate and date within the plan' using errcode = '22023';
  end if;
  update public.plan_assignments pa set assignee_id = change.assignee_id, due_date = change.due_date,
    rationale = case when (pa.assignee_id, pa.due_date) is distinct from (change.assignee_id, change.due_date)
      then 'Manually revised by a household member. Review this assignment before approval.' else pa.rationale end
  from jsonb_to_recordset(changes) as change(id uuid, assignee_id uuid, due_date date)
  where pa.id = change.id and pa.plan_id = current_plan.id and pa.household_id = current_plan.household_id;
  return (select revision from public.plans where id = current_plan.id);
end;
$$;
revoke all on function public.revise_plan_assignments(uuid, bigint, jsonb) from public, anon;
grant execute on function public.revise_plan_assignments(uuid, bigint, jsonb) to authenticated;

-- Keep older clients working for plans that have never received a vote.
-- Once voting starts, only a revision-aware review may finalize the plan.
-- Move the existing implementation so both entry points retain its checks.
alter function public.review_plan(uuid, text, text) set schema private;
revoke all on function private.review_plan(uuid, text, text) from public, anon, authenticated;

create function public.review_plan(target_plan_id uuid, requested_decision text, review_note text default null)
returns public.plans language plpgsql security definer set search_path = pg_catalog, public
as $$
declare current_plan public.plans;
begin
  if auth.uid() is null then raise exception 'Sign in to review a plan' using errcode = '28000'; end if;
  select * into current_plan from public.plans where id = target_plan_id for update;
  if not found or not private.is_household_admin(current_plan.household_id) then
    raise exception 'Only a household owner or admin can review this plan' using errcode = '42501';
  end if;
  if exists (select 1 from public.plan_votes where plan_id = target_plan_id) then
    raise exception 'This plan has votes. Use the updated app to review the current revision' using errcode = '42501';
  end if;
  return private.review_plan(target_plan_id, requested_decision, review_note);
end;
$$;
revoke all on function public.review_plan(uuid, text, text) from public, anon;
grant execute on function public.review_plan(uuid, text, text) to authenticated;

-- The updated client must review the exact revision it displayed.
create function public.review_plan_revision(target_plan_id uuid, expected_revision bigint, requested_decision text, review_note text default null)
returns public.plans language plpgsql security definer set search_path = pg_catalog, public
as $$
declare current_plan public.plans;
begin
  if auth.uid() is null then raise exception 'Sign in to review a plan' using errcode = '28000'; end if;
  select * into current_plan from public.plans where id = target_plan_id for update;
  if not found or not private.is_household_admin(current_plan.household_id) then
    raise exception 'Only a household owner or admin can review this plan' using errcode = '42501';
  end if;
  if expected_revision is distinct from current_plan.revision then
    raise exception 'This draft changed. Refresh before reviewing it' using errcode = '40001';
  end if;
  return private.review_plan(target_plan_id, requested_decision, review_note);
end;
$$;
revoke all on function public.review_plan_revision(uuid, bigint, text, text) from public, anon;
grant execute on function public.review_plan_revision(uuid, bigint, text, text) to authenticated;

alter table public.chore_assignments
  add column difficulty_at_assignment text check (difficulty_at_assignment in ('easy', 'medium', 'hard')),
  add column preference_at_assignment text check (preference_at_assignment in ('prefer', 'neutral', 'avoid'));

create function private.snapshot_assignment_fairness()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and new.chore_id is not distinct from old.chore_id
    and new.assignee_id is not distinct from old.assignee_id
    and new.household_id is not distinct from old.household_id then
    new.difficulty_at_assignment := old.difficulty_at_assignment;
    new.preference_at_assignment := old.preference_at_assignment;
    return new;
  end if;
  select c.difficulty into new.difficulty_at_assignment from public.chores c
    where c.id = new.chore_id and c.household_id = new.household_id;
  select p.preference into new.preference_at_assignment from public.chore_preferences p
    where p.household_id = new.household_id and p.chore_id = new.chore_id and p.user_id = new.assignee_id;
  return new;
end;
$$;
revoke all on function private.snapshot_assignment_fairness() from public, anon, authenticated;
create trigger snapshot_assignment_fairness before insert or update on public.chore_assignments
for each row execute function private.snapshot_assignment_fairness();

create table public.chore_assignment_reassignments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  assignment_id uuid not null,
  chore_id uuid not null,
  previous_assignee_id uuid not null,
  new_assignee_id uuid not null,
  due_date date not null,
  effort_minutes integer not null,
  previous_status text not null,
  difficulty_at_assignment text,
  preference_at_assignment text,
  changed_at timestamptz not null default now(),
  foreign key (chore_id, household_id) references public.chores(id, household_id) on delete restrict,
  foreign key (household_id, previous_assignee_id) references public.household_members(household_id, user_id) on delete restrict,
  foreign key (household_id, new_assignee_id) references public.household_members(household_id, user_id) on delete restrict
);
create index chore_reassignments_household_date_idx on public.chore_assignment_reassignments(household_id, due_date);
alter table public.chore_assignment_reassignments enable row level security;
revoke all on public.chore_assignment_reassignments from public, anon, authenticated;
grant select on public.chore_assignment_reassignments to authenticated;
grant all on public.chore_assignment_reassignments to service_role;
create policy "Members view household reassignment history" on public.chore_assignment_reassignments
for select to authenticated using (private.is_household_member(household_id));

create function private.record_chore_reassignment()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if new.household_id is distinct from old.household_id then
    raise exception 'An assignment cannot move to another household' using errcode = '22023';
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    insert into public.chore_assignment_reassignments
      (household_id, assignment_id, chore_id, previous_assignee_id, new_assignee_id, due_date,
       effort_minutes, previous_status, difficulty_at_assignment, preference_at_assignment)
    values (old.household_id, old.id, old.chore_id, old.assignee_id, new.assignee_id, old.due_date,
      old.effort_minutes, old.status, old.difficulty_at_assignment, old.preference_at_assignment);
  end if;
  return new;
end;
$$;
revoke all on function private.record_chore_reassignment() from public, anon, authenticated;
create trigger record_chore_reassignment after update on public.chore_assignments
for each row execute function private.record_chore_reassignment();

