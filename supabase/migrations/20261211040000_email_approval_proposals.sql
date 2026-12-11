-- Persist the exact server-verified email proposal and the admin's decision.
create table public.email_approval_proposals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('approved_schedule', 'chore_assignments')),
  source_key text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'sending', 'sent', 'failed')),
  recipient_ids jsonb not null,
  recipients jsonb not null,
  subject text not null check (char_length(subject) between 1 and 180),
  message text not null check (char_length(message) between 1 and 12000),
  payload_hash text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  rejected_by uuid references auth.users(id) on delete restrict,
  rejected_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);
create index email_approval_proposals_household_idx
  on public.email_approval_proposals(household_id, created_at desc);
alter table public.email_approval_proposals enable row level security;
revoke all on public.email_approval_proposals from anon, authenticated;
grant select on public.email_approval_proposals to authenticated;
create policy "Household admins can view email approval proposals"
  on public.email_approval_proposals for select to authenticated
  using (private.is_household_admin(household_id));
grant all on public.email_approval_proposals to service_role;
