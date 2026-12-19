-- Isolated database only. No emails are sent, and all fixtures are rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001', 'account-owner@example.test', '{}'),
  ('a1000000-0000-4000-8000-000000000002', 'account-member@example.test', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'account-outside@example.test', '{}');
insert into public.households (id, name, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'Accountability test', 'a1000000-0000-4000-8000-000000000001');
insert into public.household_members (household_id, user_id, role) values
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'owner'),
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'member');
insert into public.chores (id, household_id, name, frequency, estimated_minutes, created_by) values
  ('a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'Kitchen', 'one-time', 30, 'a1000000-0000-4000-8000-000000000001');
insert into public.chore_assignments (id, household_id, chore_id, assignee_id, due_date, effort_minutes, recorded_by) values
  ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001',
   'a1000000-0000-4000-8000-000000000002', '2026-12-18', 30, 'a1000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000002', true);
do $$
begin
  update public.chore_assignments set status = 'completed', completed_at = '2000-01-01', completed_by = 'a1000000-0000-4000-8000-000000000001'
    where id = 'a4000000-0000-4000-8000-000000000001';
  if not exists (select 1 from public.chore_assignments where id = 'a4000000-0000-4000-8000-000000000001'
    and completed_by = 'a1000000-0000-4000-8000-000000000002' and completed_at > '2020-01-01') then
    raise exception 'Completion actor or timestamp was spoofed';
  end if;
  if not exists (select 1 from public.chore_completion_events where assignment_id = 'a4000000-0000-4000-8000-000000000001'
    and actor_id = 'a1000000-0000-4000-8000-000000000002' and event_type = 'completed' and not legacy) then
    raise exception 'Completion event was not recorded';
  end if;
  update public.chore_assignments set completed_at = '2000-01-01', completed_by = 'a1000000-0000-4000-8000-000000000001'
    where id = 'a4000000-0000-4000-8000-000000000001';
  if exists (select 1 from public.chore_assignments where completed_at = '2000-01-01') then
    raise exception 'Existing completion timestamp was overwritten';
  end if;
  update public.chore_assignments set status = 'assigned' where id = 'a4000000-0000-4000-8000-000000000001';
  if (select count(*) from public.chore_completion_events where assignment_id = 'a4000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'Reopening did not preserve completion history';
  end if;
  begin
    insert into public.chore_completion_events (household_id, assignment_id, chore_id, chore_name, assignee_id, due_date, event_type)
      values ('a2000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001',
        'a3000000-0000-4000-8000-000000000001', 'Fake', 'a1000000-0000-4000-8000-000000000002', '2026-12-18', 'completed');
    raise exception 'Client forged a completion event';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000003', true);
do $$
begin
  if exists (select 1 from public.chore_completion_events) then raise exception 'Outsider saw completion history'; end if;
end $$;
reset role;
insert into public.email_approval_proposals
  (household_id, kind, source_key, recipient_ids, recipients, subject, message, payload_hash, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'chore_reminder', 'reminder:a4000000-0000-4000-8000-000000000001:upcoming',
   '[]', '[]', 'Reminder', 'Friendly reminder', 'test', 'a1000000-0000-4000-8000-000000000002');
do $$
begin
  begin
    insert into public.email_approval_proposals
      (household_id, kind, source_key, recipient_ids, recipients, subject, message, payload_hash, created_by) values
      ('a2000000-0000-4000-8000-000000000001', 'chore_reminder', 'reminder:a4000000-0000-4000-8000-000000000001:upcoming',
       '[]', '[]', 'Duplicate', 'Duplicate', 'test', 'a1000000-0000-4000-8000-000000000001');
    raise exception 'Duplicate active reminder was allowed';
  exception when unique_violation then null; end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000002', true);
do $$
begin
  if (select count(*) from public.email_approval_proposals where kind = 'chore_reminder') <> 1 then
    raise exception 'Member cannot see their own proposal';
  end if;
  begin
    update public.email_approval_proposals set status = 'approved' where kind = 'chore_reminder';
    raise exception 'Member directly approved a proposal';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000003', true);
do $$
begin
  if exists (select 1 from public.email_approval_proposals) then raise exception 'Outsider saw proposals'; end if;
end $$;
reset role;
insert into public.email_approval_proposals
  (household_id, kind, source_key, status, recipient_ids, recipients, subject, message, payload_hash, created_by) values
  ('a2000000-0000-4000-8000-000000000001', 'chore_reminder', 'reminder:a4000000-0000-4000-8000-000000000002:upcoming',
   'draft', '[]', '[]', 'Private draft', 'Friendly reminder', 'test', 'a1000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', true);
do $$
begin
  if exists (select 1 from public.email_approval_proposals where status = 'draft') then
    raise exception 'An admin saw another member’s unsubmitted draft';
  end if;
  if not exists (select 1 from public.email_approval_proposals where status = 'pending') then
    raise exception 'An admin cannot see a submitted reminder';
  end if;
end $$;
reset role;
rollback;
