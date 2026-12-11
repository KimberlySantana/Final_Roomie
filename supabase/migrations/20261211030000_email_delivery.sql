-- Server-owned email delivery records prevent repeat sends for one notification.
create table public.email_deliveries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  dedupe_key text not null,
  kind text not null check (kind in ('approved_schedule', 'chore_assignments')),
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  recipients jsonb not null default '[]'::jsonb,
  subject text not null,
  resend_id text,
  error_message text,
  requested_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  sent_at timestamptz,
  unique (household_id, dedupe_key)
);
alter table public.email_deliveries enable row level security;
revoke all on public.email_deliveries from anon, authenticated;
grant select on public.email_deliveries to authenticated;
create policy "Household admins can view email delivery status"
  on public.email_deliveries for select to authenticated
  using (private.is_household_admin(household_id));
grant all on public.email_deliveries to service_role;
