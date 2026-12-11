-- Roomie planning and server-agent foundation.
-- This migration creates empty, household-scoped storage for the Skill's
-- required inputs and draft-only outputs. It does not create calendar events.

create or replace function private.is_user_in_same_household(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.household_members as viewer
      join public.household_members as target
        on target.household_id = viewer.household_id
      where viewer.user_id = auth.uid()
        and viewer.status = 'active'
        and target.user_id = target_user_id
        and target.status = 'active'
    );
$$;

-- Planning rows that belong to a person are retained for audit/history when
-- that person leaves. Their personal availability and preferences are hidden
-- from the household once their membership is no longer active.
create or replace function private.is_active_household_member(
  target_household_id uuid,
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.household_members as member
    where member.household_id = target_household_id
      and member.user_id = target_user_id
      and member.status = 'active'
  );
$$;

create table public.chores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text,
  frequency text not null check (char_length(btrim(frequency)) between 1 and 80),
  estimated_minutes integer not null check (estimated_minutes between 1 and 1440),
  active boolean not null default true,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  unique (id, household_id),
  foreign key (household_id, created_by)
    references public.household_members (household_id, user_id)
    on delete restrict
);

create table public.availability (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  timezone text not null default 'UTC',
  created_at timestamptz not null default timezone('utc', now()),
  check (start_time < end_time),
  foreign key (household_id, user_id)
    references public.household_members (household_id, user_id)
    on delete cascade
);

create table public.chore_preferences (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chore_id uuid not null,
  preference text not null check (preference in ('prefer', 'neutral', 'avoid')),
  weight smallint not null default 0 check (weight between -2 and 2),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (household_id, user_id, chore_id),
  foreign key (household_id, user_id)
    references public.household_members (household_id, user_id)
    on delete cascade,
  foreign key (chore_id, household_id)
    references public.chores (id, household_id)
    on delete cascade
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete restrict,
  week_start date not null,
  week_end date not null,
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'approved', 'rejected', 'archived')),
  skill_name text not null,
  skill_hash text not null,
  model text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  unique (id, household_id),
  check (week_start <= week_end),
  foreign key (household_id, created_by)
    references public.household_members (household_id, user_id)
    on delete restrict
);

create table public.plan_assignments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  household_id uuid not null references public.households (id) on delete cascade,
  chore_id uuid not null,
  assignee_id uuid not null references auth.users (id) on delete restrict,
  due_date date not null,
  effort_minutes integer not null check (effort_minutes between 1 and 1440),
  rationale text not null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (plan_id, chore_id, due_date),
  foreign key (plan_id, household_id)
    references public.plans (id, household_id)
    on delete restrict,
  foreign key (chore_id, household_id)
    references public.chores (id, household_id)
    on delete restrict,
  foreign key (household_id, assignee_id)
    references public.household_members (household_id, user_id)
    on delete restrict
);


-- Roomie Google Calendar integration
-- Google credentials and event records are backend-only.

create table public.google_calendar_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  google_email text,
  google_subject text not null unique,
  refresh_token_ciphertext text not null,
  refresh_token_iv text not null,
  encryption_key_version smallint not null default 1,
  connection_status text not null default 'connected'
    check (connection_status in ('connected', 'revoked', 'error')),
  last_error text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.google_calendar_events (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique
    references public.chore_assignments(id) on delete restrict,
  google_event_id text,
  calendar_id text not null default 'primary',
  sync_status text not null default 'pending'
    check (sync_status in ('pending', 'synced', 'failed')),
  last_error text,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (calendar_id, google_event_id)
);

alter table public.google_calendar_connections enable row level security;
alter table public.google_calendar_events enable row level security;

revoke all on public.google_calendar_connections from public, anon, authenticated;
revoke all on public.google_calendar_events from public, anon, authenticated;

grant all privileges on public.google_calendar_connections to service_role;
grant all privileges on public.google_calendar_events to service_role;

create index google_calendar_events_sync_status_idx
  on public.google_calendar_events(sync_status);
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete restrict,
  plan_id uuid,
  status text not null check (status in ('started', 'needs_input', 'succeeded', 'failed')),
  skill_name text not null,
  skill_hash text not null,
  model text,
  week_start date,
  week_end date,
  input_summary jsonb not null default '{}'::jsonb,
  missing_inputs jsonb not null default '[]'::jsonb,
  error_message text,
  started_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  foreign key (household_id, requested_by)
    references public.household_members (household_id, user_id)
    on delete restrict,
  foreign key (plan_id, household_id)
    references public.plans (id, household_id)
    on delete restrict
);

create index chores_household_active_idx on public.chores (household_id, active);
create index availability_household_user_idx on public.availability (household_id, user_id, weekday);
create index chore_preferences_household_user_idx on public.chore_preferences (household_id, user_id);
create index plans_household_status_idx on public.plans (household_id, status, week_start);
create index plan_assignments_household_due_idx on public.plan_assignments (household_id, due_date);
create index chore_assignments_household_due_idx on public.chore_assignments (household_id, due_date desc);
create index agent_runs_household_started_idx on public.agent_runs (household_id, started_at desc);

create or replace function private.is_household_admin(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.household_members as member
      where member.household_id = target_household_id
        and member.user_id = auth.uid()
        and member.status = 'active'
        and member.role in ('owner', 'admin')
    );
$$;

-- Approval is deliberately exposed as a narrow server-side database action.
-- Clients cannot update plans directly or choose an arbitrary status.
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

  return reviewed_plan;
end;
$$;

alter table public.chores enable row level security;
alter table public.availability enable row level security;
alter table public.chore_preferences enable row level security;
alter table public.plans enable row level security;
alter table public.plan_assignments enable row level security;
alter table public.chore_assignments enable row level security;
alter table public.agent_runs enable row level security;

create policy "Housemates can view basic profiles"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or private.is_user_in_same_household(id));

create policy "Members can view household chores"
  on public.chores for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Household admins can create household chores"
  on public.chores for insert
  to authenticated
  with check (private.is_household_admin(household_id) and (select auth.uid()) = created_by);

create policy "Household admins can update household chores"
  on public.chores for update
  to authenticated
  using (private.is_household_admin(household_id))
  with check (private.is_household_admin(household_id));

create policy "Household admins can delete household chores"
  on public.chores for delete
  to authenticated
  using (private.is_household_admin(household_id));

create policy "Members can view household availability"
  on public.availability for select
  to authenticated
  using (
    private.is_household_member(household_id)
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Users can create their own availability"
  on public.availability for insert
  to authenticated
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Users can update their own availability"
  on public.availability for update
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  )
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Users can delete their own availability"
  on public.availability for delete
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Members can view household preferences"
  on public.chore_preferences for select
  to authenticated
  using (
    private.is_household_member(household_id)
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Users can create their own chore preferences"
  on public.chore_preferences for insert
  to authenticated
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Users can update their own chore preferences"
  on public.chore_preferences for update
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  )
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Users can delete their own chore preferences"
  on public.chore_preferences for delete
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = user_id
    and private.is_active_household_member(household_id, user_id)
  );

create policy "Members can view household plans"
  on public.plans for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Members can view plan assignments"
  on public.plan_assignments for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Plan creators and admins can create unapproved plan assignments"
  on public.plan_assignments for insert
  to authenticated
  with check (
    private.is_household_member(household_id)
    and exists (
      select 1 from public.plans p
      where p.id = plan_assignments.plan_id
        and p.household_id = plan_assignments.household_id
        and p.status in ('draft', 'pending_review')
        and (
          p.created_by = (select auth.uid())
          or private.is_household_admin(plan_assignments.household_id)
        )
    )
    and exists (
      select 1 from public.chores c
      where c.id = plan_assignments.chore_id
        and c.household_id = plan_assignments.household_id
        and c.active
    )
    and private.is_active_household_member(plan_assignments.household_id, plan_assignments.assignee_id)
  );

create policy "Plan creators and admins can update unapproved plan assignments"
  on public.plan_assignments for update
  to authenticated
  using (
    private.is_household_member(household_id)
    and exists (
      select 1 from public.plans p
      where p.id = plan_assignments.plan_id
        and p.household_id = plan_assignments.household_id
        and p.status in ('draft', 'pending_review')
        and (
          p.created_by = (select auth.uid())
          or private.is_household_admin(plan_assignments.household_id)
        )
    )
  )
  with check (
    private.is_household_member(household_id)
    and exists (
      select 1 from public.plans p
      where p.id = plan_assignments.plan_id
        and p.household_id = plan_assignments.household_id
        and p.status in ('draft', 'pending_review')
        and (
          p.created_by = (select auth.uid())
          or private.is_household_admin(plan_assignments.household_id)
        )
    )
    and exists (
      select 1 from public.chores c
      where c.id = plan_assignments.chore_id
        and c.household_id = plan_assignments.household_id
        and c.active
    )
    and private.is_active_household_member(plan_assignments.household_id, plan_assignments.assignee_id)
  );

create policy "Plan creators and admins can delete unapproved plan assignments"
  on public.plan_assignments for delete
  to authenticated
  using (
    private.is_household_member(household_id)
    and exists (
      select 1 from public.plans p
      where p.id = plan_assignments.plan_id
        and p.household_id = plan_assignments.household_id
        and p.status in ('draft', 'pending_review')
        and (
          p.created_by = (select auth.uid())
          or private.is_household_admin(plan_assignments.household_id)
        )
    )
  );

create policy "Members can view assignment history"
  on public.chore_assignments for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Users can record their household assignment history"
  on public.chore_assignments for insert
  to authenticated
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = recorded_by
  );

create policy "Users can update their recorded assignment history"
  on public.chore_assignments for update
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = recorded_by
  )
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = recorded_by
  );

create policy "Users can delete their recorded assignment history"
  on public.chore_assignments for delete
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = recorded_by);

create policy "Members can view agent runs"
  on public.agent_runs for select
  to authenticated
  using (private.is_household_member(household_id));

-- The project uses explicit Data API exposure. Do not grant anon access to
-- household planning data. Plan and agent-run writes are server-only so the
-- client cannot forge Skill hashes, model provenance, or execution status.
grant usage on schema public to authenticated;

revoke all on table public.chores, public.availability, public.chore_preferences,
  public.plans, public.plan_assignments, public.chore_assignments, public.agent_runs
  from anon, public;

grant select on public.chores, public.availability, public.chore_preferences,
  public.plans, public.plan_assignments, public.chore_assignments, public.agent_runs to authenticated;
grant insert, update, delete on public.chores, public.availability, public.chore_preferences,
  public.plan_assignments, public.chore_assignments to authenticated;
revoke insert, update, delete on public.plans, public.agent_runs from authenticated;

grant select, insert, update, delete on public.chores, public.availability, public.chore_preferences,
  public.plans, public.plan_assignments, public.chore_assignments, public.agent_runs to service_role;

revoke all on function private.is_user_in_same_household(uuid) from anon, public;
revoke all on function private.is_active_household_member(uuid, uuid) from anon, public;
revoke all on function private.is_household_admin(uuid) from anon, public;
grant execute on function private.is_user_in_same_household(uuid) to authenticated;
grant execute on function private.is_active_household_member(uuid, uuid) to authenticated;
grant execute on function private.is_household_admin(uuid) to authenticated;
revoke all on function public.review_plan(uuid, text, text) from anon, public;
grant execute on function public.review_plan(uuid, text, text) to authenticated;

-- RLS controls which profile rows are visible; column privileges additionally
-- prevent housemates from reading internal timestamps or other future fields.
revoke select on table public.profiles from authenticated;
grant select (id, display_name, timezone) on table public.profiles to authenticated;
