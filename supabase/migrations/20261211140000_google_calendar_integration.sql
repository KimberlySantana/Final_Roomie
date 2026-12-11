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
