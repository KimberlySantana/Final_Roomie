-- Record completion actions without inventing actors for older assignments.
alter table public.chore_assignments
  add column completed_by uuid references auth.users(id) on delete set null;

create table public.chore_completion_events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  assignment_id uuid not null,
  chore_id uuid not null,
  chore_name text not null,
  assignee_id uuid not null,
  due_date date not null,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('completed', 'reopened')),
  occurred_at timestamptz,
  legacy boolean not null default false
);
-- Assignment IDs and names are snapshots so history survives removal.
create index chore_completion_events_household_idx
  on public.chore_completion_events(household_id, occurred_at desc);
alter table public.chore_completion_events enable row level security;
revoke all on public.chore_completion_events from public, anon, authenticated;
grant select on public.chore_completion_events to authenticated;
grant all on public.chore_completion_events to service_role;
create policy "Members view household completion history" on public.chore_completion_events
  for select to authenticated using (private.is_household_member(household_id));

insert into public.chore_completion_events
  (household_id, assignment_id, chore_id, chore_name, assignee_id, due_date, event_type, occurred_at, legacy)
select a.household_id, a.id, a.chore_id, c.name, a.assignee_id, a.due_date, 'completed', a.completed_at, true
from public.chore_assignments a join public.chores c on c.id = a.chore_id and c.household_id = a.household_id
where a.status = 'completed';

create function private.stamp_chore_completion()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare actor uuid := auth.uid();
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      new.completed_at := old.completed_at;
      -- Permit the foreign key's SET NULL when an account is removed.
      if old.completed_by is not null and new.completed_by is null
        and not exists (select 1 from auth.users where id = old.completed_by) then
        new.completed_by := null;
      else
        new.completed_by := old.completed_by;
      end if;
      return new;
    end if;
  end if;
  if new.status = 'completed' or (tg_op = 'UPDATE' and old.status = 'completed') then
    if actor is not null and not private.is_active_household_member(new.household_id, actor) then
      raise exception 'Only active household members can record completion' using errcode = '42501';
    end if;
    if new.status = 'completed' then
      new.completed_at := clock_timestamp();
      new.completed_by := actor;
    else
      new.completed_at := null;
      new.completed_by := null;
    end if;
  else
    new.completed_at := null;
    new.completed_by := null;
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_chore_completion() from public, anon, authenticated;
create trigger stamp_chore_completion before insert or update on public.chore_assignments
for each row execute function private.stamp_chore_completion();

create function private.record_chore_completion()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare event text;
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    event := 'completed';
  elsif tg_op = 'UPDATE' and old.status = 'completed' and new.status <> 'completed' then
    event := 'reopened';
  else return new;
  end if;
  insert into public.chore_completion_events
    (household_id, assignment_id, chore_id, chore_name, assignee_id, due_date, actor_id, event_type, occurred_at)
  select new.household_id, new.id, new.chore_id, c.name, new.assignee_id, new.due_date, auth.uid(), event, clock_timestamp()
  from public.chores c where c.id = new.chore_id and c.household_id = new.household_id;
  return new;
end;
$$;
revoke all on function private.record_chore_completion() from public, anon, authenticated;
create trigger record_chore_completion after insert or update on public.chore_assignments
for each row execute function private.record_chore_completion();

alter table public.email_deliveries drop constraint email_deliveries_kind_check;
alter table public.email_deliveries add constraint email_deliveries_kind_check
  check (kind in ('approved_schedule', 'chore_assignments', 'chore_reminder'));
alter table public.email_approval_proposals drop constraint email_approval_proposals_kind_check;
alter table public.email_approval_proposals add constraint email_approval_proposals_kind_check
  check (kind in ('approved_schedule', 'chore_assignments', 'chore_reminder'));
alter table public.email_approval_proposals drop constraint email_approval_proposals_status_check;
alter table public.email_approval_proposals add constraint email_approval_proposals_status_check
  check (status in ('draft', 'pending', 'approved', 'rejected', 'sending', 'sent', 'failed'));
alter table public.email_approval_proposals add column source_fingerprint text;
-- One active proposal per occurrence and phase. Delivery uniqueness is also
-- enforced independently by email_deliveries.
create unique index one_active_chore_reminder
  on public.email_approval_proposals(household_id, source_key)
  where kind = 'chore_reminder' and status in ('pending', 'approved', 'sending', 'sent');
create unique index one_reminder_draft_per_creator
  on public.email_approval_proposals(household_id, source_key, created_by)
  where kind = 'chore_reminder' and status = 'draft';
create policy "Members view their own reminder proposals" on public.email_approval_proposals
  for select to authenticated using (
    kind = 'chore_reminder' and created_by = (select auth.uid())
    and private.is_household_member(household_id)
  );
create policy "Reminder drafts remain private to their creator" on public.email_approval_proposals
  as restrictive for select to authenticated using (
    kind <> 'chore_reminder' or status <> 'draft' or created_by = (select auth.uid())
  );
