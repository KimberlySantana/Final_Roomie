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

create table public.chores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text,
  frequency text not null check (char_length(btrim(frequency)) between 1 and 80),
  estimated_minutes integer not null check (estimated_minutes between 1 and 1440),
  active boolean not null default true,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now())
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
  check (start_time < end_time)
);

create table public.chore_preferences (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chore_id uuid not null references public.chores (id) on delete cascade,
  preference text not null check (preference in ('prefer', 'neutral', 'avoid')),
  weight smallint not null default 0 check (weight between -2 and 2),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (household_id, user_id, chore_id)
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
  check (week_start <= week_end)
);

create table public.plan_assignments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  chore_id uuid not null references public.chores (id) on delete restrict,
  assignee_id uuid not null references auth.users (id) on delete restrict,
  due_date date not null,
  effort_minutes integer not null check (effort_minutes between 1 and 1440),
  rationale text not null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (plan_id, chore_id, due_date),
  foreign key (plan_id, household_id) references public.plans (id, household_id) on delete cascade
);

create table public.chore_assignments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  chore_id uuid not null references public.chores (id) on delete restrict,
  assignee_id uuid not null references auth.users (id) on delete restrict,
  plan_id uuid references public.plans (id) on delete set null,
  due_date date not null,
  status text not null default 'assigned' check (status in ('assigned', 'completed', 'skipped', 'missed')),
  effort_minutes integer not null check (effort_minutes between 1 and 1440),
  recorded_by uuid not null references auth.users (id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete restrict,
  plan_id uuid references public.plans (id) on delete set null,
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
  completed_at timestamptz
);

create index chores_household_active_idx on public.chores (household_id, active);
create index availability_household_user_idx on public.availability (household_id, user_id, weekday);
create index chore_preferences_household_user_idx on public.chore_preferences (household_id, user_id);
create index plans_household_status_idx on public.plans (household_id, status, week_start);
create index plan_assignments_household_due_idx on public.plan_assignments (household_id, due_date);
create index chore_assignments_household_due_idx on public.chore_assignments (household_id, due_date desc);
create index agent_runs_household_started_idx on public.agent_runs (household_id, started_at desc);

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

create policy "Members can create household chores"
  on public.chores for insert
  to authenticated
  with check (private.is_household_member(household_id) and (select auth.uid()) = created_by);

create policy "Creators can update household chores"
  on public.chores for update
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = created_by)
  with check (private.is_household_member(household_id) and (select auth.uid()) = created_by);

create policy "Creators can delete household chores"
  on public.chores for delete
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = created_by);

create policy "Members can view household availability"
  on public.availability for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Users can create their own availability"
  on public.availability for insert
  to authenticated
  with check (private.is_household_member(household_id) and (select auth.uid()) = user_id);

create policy "Users can update their own availability"
  on public.availability for update
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = user_id)
  with check (private.is_household_member(household_id) and (select auth.uid()) = user_id);

create policy "Users can delete their own availability"
  on public.availability for delete
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = user_id);

create policy "Members can view household preferences"
  on public.chore_preferences for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Users can create their own chore preferences"
  on public.chore_preferences for insert
  to authenticated
  with check (private.is_household_member(household_id) and (select auth.uid()) = user_id);

create policy "Users can update their own chore preferences"
  on public.chore_preferences for update
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = user_id)
  with check (private.is_household_member(household_id) and (select auth.uid()) = user_id);

create policy "Users can delete their own chore preferences"
  on public.chore_preferences for delete
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = user_id);

create policy "Members can view household plans"
  on public.plans for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Members can create draft plans"
  on public.plans for insert
  to authenticated
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = created_by
    and status = 'draft'
  );

create policy "Creators can edit unapproved plans"
  on public.plans for update
  to authenticated
  using (
    private.is_household_member(household_id)
    and (select auth.uid()) = created_by
    and status in ('draft', 'pending_review')
  )
  with check (
    private.is_household_member(household_id)
    and (select auth.uid()) = created_by
    and status in ('draft', 'pending_review')
  );

create policy "Members can view plan assignments"
  on public.plan_assignments for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Members can create draft plan assignments"
  on public.plan_assignments for insert
  to authenticated
  with check (
    private.is_household_member(household_id)
    and exists (
      select 1 from public.plans p
      where p.id = plan_id
        and p.household_id = household_id
        and p.created_by = (select auth.uid())
        and p.status = 'draft'
    )
  );

create policy "Members can view assignment history"
  on public.chore_assignments for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Users can record their household assignment history"
  on public.chore_assignments for insert
  to authenticated
  with check (private.is_household_member(household_id) and (select auth.uid()) = recorded_by);

create policy "Users can update their recorded assignment history"
  on public.chore_assignments for update
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = recorded_by)
  with check (private.is_household_member(household_id) and (select auth.uid()) = recorded_by);

create policy "Users can delete their recorded assignment history"
  on public.chore_assignments for delete
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = recorded_by);

create policy "Members can view agent runs"
  on public.agent_runs for select
  to authenticated
  using (private.is_household_member(household_id));

create policy "Members can create their agent runs"
  on public.agent_runs for insert
  to authenticated
  with check (private.is_household_member(household_id) and (select auth.uid()) = requested_by);

create policy "Requesters can update their agent runs"
  on public.agent_runs for update
  to authenticated
  using (private.is_household_member(household_id) and (select auth.uid()) = requested_by)
  with check (private.is_household_member(household_id) and (select auth.uid()) = requested_by);

-- The project uses explicit Data API exposure. Do not grant anon access to
-- household planning data. Client reads/writes remain RLS-protected.
grant usage on schema public to authenticated;
grant select on public.chores, public.availability, public.chore_preferences,
  public.plans, public.plan_assignments, public.chore_assignments, public.agent_runs to authenticated;
grant insert, update, delete on public.chores, public.availability, public.chore_preferences,
  public.plans, public.plan_assignments, public.chore_assignments, public.agent_runs to authenticated;
grant select, insert, update, delete on public.chores, public.availability, public.chore_preferences,
  public.plans, public.plan_assignments, public.chore_assignments, public.agent_runs to service_role;

grant execute on function private.is_user_in_same_household(uuid) to authenticated;
