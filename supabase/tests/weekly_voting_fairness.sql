-- Run only against an isolated local Supabase database after applying migrations.
-- Every fixture and mutation is rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('81000000-0000-4000-8000-000000000001', 'roomie-owner@example.test', '{}'),
  ('81000000-0000-4000-8000-000000000002', 'roomie-member@example.test', '{}'),
  ('81000000-0000-4000-8000-000000000003', 'roomie-outside@example.test', '{}');
insert into public.households (id, name, created_by) values
  ('82000000-0000-4000-8000-000000000001', 'Voting test', '81000000-0000-4000-8000-000000000001'),
  ('82000000-0000-4000-8000-000000000002', 'Other test', '81000000-0000-4000-8000-000000000003');
insert into public.household_members (household_id, user_id, role) values
  ('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'owner'),
  ('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000002', 'member'),
  ('82000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000003', 'owner');
insert into public.chores (id, household_id, name, frequency, estimated_minutes, difficulty, created_by) values
  ('83000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Kitchen', 'weekly', 30, 'hard', '81000000-0000-4000-8000-000000000001');
insert into public.chore_preferences (household_id, user_id, chore_id, preference) values
  ('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', 'avoid');
insert into public.availability (household_id, user_id, weekday, start_time, end_time, timezone) values
  ('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 1, '09:00', '10:00', 'UTC');
insert into public.plans (id, household_id, created_by, week_start, week_end, skill_name, skill_hash) values
  ('84000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '2026-12-21', '2026-12-27', 'test', 'test'),
  ('84000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '2026-12-28', '2027-01-03', 'test', 'test');
insert into public.plan_assignments (id, plan_id, household_id, chore_id, assignee_id, due_date, effort_minutes, rationale) values
  ('85000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '2026-12-21', 30, 'Test'),
  ('85000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '2026-12-28', 30, 'Test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
declare p uuid := '84000000-0000-4000-8000-000000000001';
begin
  perform public.cast_plan_vote(p, 2, 'approve', 'Looks good');
  perform public.cast_plan_vote(p, 2, 'request_changes', 'Please rotate');
  if (select count(*) from public.plan_votes where plan_id = p) <> 1
    or (select vote from public.plan_votes where plan_id = p) <> 'request_changes' then
    raise exception 'A vote must be replaceable and unique';
  end if;
  begin
    insert into public.plan_votes values (p, '82000000-0000-4000-8000-000000000001', 2, '81000000-0000-4000-8000-000000000001', 'approve', null, now());
    raise exception 'Direct vote write was allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.review_plan_revision(p, 2, 'approved', null);
    raise exception 'Member approved a plan';
  exception when insufficient_privilege then null; end;
  begin
    perform public.revise_plan_assignments(p, 2, '[{"id":"85000000-0000-4000-8000-000000000001","assignee_id":"81000000-0000-4000-8000-000000000002","due_date":"2026-12-21"}]');
    raise exception 'Member edited another creator’s draft';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.plan_votes) then raise exception 'Cross-household vote visibility'; end if;
  begin
    perform public.cast_plan_vote('84000000-0000-4000-8000-000000000001', 2, 'approve', null);
    raise exception 'Outsider voted';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"81000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare p uuid := '84000000-0000-4000-8000-000000000001';
begin
  perform public.revise_plan_assignments(p, 2, '[{"id":"85000000-0000-4000-8000-000000000001","assignee_id":"81000000-0000-4000-8000-000000000001","due_date":"2026-12-22"}]');
  perform public.revise_plan_assignments(p, 3, '[{"id":"85000000-0000-4000-8000-000000000001","assignee_id":"81000000-0000-4000-8000-000000000001","due_date":"2026-12-21"}]');
  -- Two revisions are tested separately and the second becomes the voting baseline.
  if (select revision from public.plans where id = p) <> 4 then
    raise exception 'Atomic edits did not advance revisions';
  end if;
  begin
    perform public.revise_plan_assignments(p, 3, '[{"id":"85000000-0000-4000-8000-000000000001","assignee_id":"81000000-0000-4000-8000-000000000001","due_date":"2026-12-21"}]');
    raise exception 'Stale edit was allowed';
  exception when serialization_failure then null; end;
  begin
    perform public.revise_plan_assignments(p, 4, '[{"id":"85000000-0000-4000-8000-000000000001","assignee_id":"81000000-0000-4000-8000-000000000001","due_date":"2026-12-22"},{"id":"85000000-0000-4000-8000-000000000099","assignee_id":"81000000-0000-4000-8000-000000000001","due_date":"2026-12-22"}]');
    raise exception 'Invalid batch was allowed';
  exception when invalid_parameter_value then null; end;
  if (select revision from public.plans where id = p) <> 4
    or exists (select 1 from public.plan_votes where plan_id = p) then
    raise exception 'Revision did not reset visible votes';
  end if;
  begin
    perform public.cast_plan_vote(p, 2, 'approve', null);
    raise exception 'Stale vote was allowed';
  exception when serialization_failure then null; end;
  begin
    perform public.review_plan_revision(p, 2, 'approved', null);
    raise exception 'Stale review was allowed';
  exception when serialization_failure then null; end;
  begin
    perform public.review_plan(p, 'approved', null);
    raise exception 'Legacy review bypass was allowed';
  exception when insufficient_privilege then null; end;
  perform public.cast_plan_vote(p, 4, 'approve', null);
  update public.chores set name = 'Kitchen counters' where id = '83000000-0000-4000-8000-000000000001';
  if (select revision from public.plans where id = p) <> 5
    or exists (select 1 from public.plan_votes where plan_id = p) then
    raise exception 'Chore detail changes did not reset votes';
  end if;
  perform public.cast_plan_vote(p, 5, 'approve', null);
  perform public.review_plan_revision(p, 5, 'approved', null);
  if (select count(*) from public.chore_assignments where plan_id = p
      and difficulty_at_assignment = 'hard' and preference_at_assignment = 'avoid') <> 1 then
    raise exception 'Assignment snapshots were not recorded';
  end if;
  begin
    perform public.cast_plan_vote(p, 5, 'request_changes', null);
    raise exception 'Approved plan accepted a vote';
  exception when object_not_in_prerequisite_state then null; end;
  update public.chore_assignments set assignee_id = '81000000-0000-4000-8000-000000000002'
    where plan_id = p;
  if (select count(*) from public.chore_assignment_reassignments where previous_assignee_id = '81000000-0000-4000-8000-000000000001'
      and difficulty_at_assignment = 'hard' and preference_at_assignment = 'avoid') <> 1 then
    raise exception 'Reassignment history was not retained';
  end if;
  -- Older clients can still approve a plan that has never received votes.
  perform public.review_plan('84000000-0000-4000-8000-000000000002', 'approved', null);
  if (select status from public.plans where id = '84000000-0000-4000-8000-000000000002') <> 'approved' then
    raise exception 'Legacy approval failed for an unvoted plan';
  end if;
end $$;
reset role;
update public.household_members set status = 'left'
  where household_id = '82000000-0000-4000-8000-000000000001' and user_id = '81000000-0000-4000-8000-000000000002';
update public.plans set status = 'draft' where id = '84000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.chore_assignment_reassignments) then raise exception 'Inactive member saw history'; end if;
  begin
    perform public.cast_plan_vote('84000000-0000-4000-8000-000000000001', 5, 'approve', null);
    raise exception 'Inactive member voted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
