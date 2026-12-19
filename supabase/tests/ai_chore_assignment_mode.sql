-- Run only in an isolated database. All fixtures are rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('91000000-0000-4000-8000-000000000001', 'ai-owner@example.test', '{}'),
  ('91000000-0000-4000-8000-000000000002', 'ai-member@example.test', '{}'),
  ('91000000-0000-4000-8000-000000000003', 'ai-outside@example.test', '{}');
insert into public.households (id, name, created_by) values
  ('92000000-0000-4000-8000-000000000001', 'AI test', '91000000-0000-4000-8000-000000000001');
insert into public.household_members (household_id, user_id, role) values
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', 'owner'),
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000002', 'member');
insert into public.chores (id, household_id, name, frequency, estimated_minutes, difficulty, created_by,
  assignment_mode, ai_due_date, ai_pending) values
  ('93000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', 'Kitchen', 'one-time', 30, 'hard', '91000000-0000-4000-8000-000000000001', 'manual', null, false),
  ('93000000-0000-4000-8000-000000000002', '92000000-0000-4000-8000-000000000001', 'Laundry', 'one-time', 20, 'easy', '91000000-0000-4000-8000-000000000001', 'ai', '2026-12-21', true),
  ('93000000-0000-4000-8000-000000000003', '92000000-0000-4000-8000-000000000001', 'Dishes', 'one-time', 20, 'easy', '91000000-0000-4000-8000-000000000001', 'manual', null, false);
insert into public.chore_assignments (id, household_id, chore_id, assignee_id, due_date, effort_minutes, recorded_by, status) values
  ('94000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000002', '2026-12-21', 30, '91000000-0000-4000-8000-000000000001', 'assigned'),
  ('94000000-0000-4000-8000-000000000003', '92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000002', '2026-12-21', 20, '91000000-0000-4000-8000-000000000001', 'completed');
insert into public.availability (household_id, user_id, weekday, start_time, end_time, timezone) values
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', 1, '09:00', '11:00', 'UTC');

set local role authenticated;
select set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000002', true);
do $$
begin
  begin
    perform public.set_chore_assignment_mode('93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001', 'ai', '2026-12-21', null, 30);
    raise exception 'Member changed assignment mode';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.chore_assignments (household_id, chore_id, assignee_id, due_date, effort_minutes, recorded_by)
    values ('92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000002',
      '91000000-0000-4000-8000-000000000002', '2026-12-21', 20, '91000000-0000-4000-8000-000000000002');
    raise exception 'Client assigned a Roomie chore without approval';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000003', true);
do $$
begin
  begin
    perform public.set_chore_assignment_mode('93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001', 'ai', '2026-12-21', null, 30);
    raise exception 'Outsider changed assignment mode';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true);
do $$
begin
  begin
    perform public.set_chore_assignment_mode('93000000-0000-4000-8000-000000000003',
      '94000000-0000-4000-8000-000000000003', 'ai', '2026-12-21', null, 20);
    raise exception 'Completed assignment was released';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    update public.chore_assignments set status = 'released' where id = '94000000-0000-4000-8000-000000000001';
    raise exception 'Client released an assignment directly';
  exception when insufficient_privilege then null; end;
  perform public.set_chore_assignment_mode('93000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001', 'ai', '2026-12-21', null, 30);
  if not exists (select 1 from public.chore_assignments where id = '94000000-0000-4000-8000-000000000001'
    and status = 'released' and assignee_id = '91000000-0000-4000-8000-000000000002') then
    raise exception 'Original assignment history was lost';
  end if;
  if exists (select 1 from public.chore_assignments where chore_id = '93000000-0000-4000-8000-000000000001' and status = 'assigned') then
    raise exception 'Roomie assigned before approval';
  end if;
  begin
    delete from public.chore_assignments where id = '94000000-0000-4000-8000-000000000001';
    raise exception 'Released history was deleted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.plans (id, household_id, created_by, week_start, week_end, skill_name, skill_hash) values
  ('95000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '2026-12-21', '2026-12-27', 'test', 'test'),
  ('95000000-0000-4000-8000-000000000002', '92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '2026-12-21', '2026-12-27', 'test', 'test'),
  ('95000000-0000-4000-8000-000000000003', '92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '2026-12-21', '2026-12-27', 'test', 'test');
insert into public.plan_assignments (plan_id, household_id, chore_id, assignee_id, due_date, effort_minutes, rationale) values
  ('95000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '2026-12-21', 30, 'Available'),
  ('95000000-0000-4000-8000-000000000002', '92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', '2026-12-21', 20, 'Available'),
  ('95000000-0000-4000-8000-000000000003', '92000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', '2026-12-21', 20, 'Available');
set local role authenticated;
do $$
declare revision bigint;
begin
  select p.revision into revision from public.plans p where id = '95000000-0000-4000-8000-000000000001';
  perform public.review_plan_revision('95000000-0000-4000-8000-000000000001', revision, 'approved', null);
  if not exists (select 1 from public.chore_assignments where plan_id = '95000000-0000-4000-8000-000000000001'
    and chore_id = '93000000-0000-4000-8000-000000000001' and status = 'assigned')
    or (select ai_pending from public.chores where id = '93000000-0000-4000-8000-000000000001') then
    raise exception 'Approval did not create the assignment and clear the pending request';
  end if;
  select p.revision into revision from public.plans p where id = '95000000-0000-4000-8000-000000000002';
  perform public.cast_plan_vote('95000000-0000-4000-8000-000000000002', revision, 'approve', null);
  perform public.set_chore_assignment_mode('93000000-0000-4000-8000-000000000002', null,
    'ai', '2026-12-23', null, 20);
  if exists (select 1 from public.plan_votes where plan_id = '95000000-0000-4000-8000-000000000002') then
    raise exception 'Changing the due date did not invalidate votes';
  end if;
  select p.revision into revision from public.plans p where id = '95000000-0000-4000-8000-000000000003';
  begin
    perform public.review_plan_revision('95000000-0000-4000-8000-000000000003', revision, 'approved', null);
    raise exception 'A chore was approved before its due date';
  exception when invalid_parameter_value then null; end;
  select p.revision into revision from public.plans p where id = '95000000-0000-4000-8000-000000000002';
  perform public.set_chore_assignment_mode('93000000-0000-4000-8000-000000000002', null,
    'manual', '2026-12-22', '91000000-0000-4000-8000-000000000001', 20);
  if (select p.revision from public.plans p where id = '95000000-0000-4000-8000-000000000002') <= revision then
    raise exception 'Changing mode did not invalidate the draft';
  end if;
  select p.revision into revision from public.plans p where id = '95000000-0000-4000-8000-000000000002';
  begin
    perform public.review_plan_revision('95000000-0000-4000-8000-000000000002', revision, 'approved', null);
    raise exception 'A manually assigned chore was approved in a stale draft';
  exception when invalid_parameter_value then null; end;
end $$;
reset role;
rollback;
