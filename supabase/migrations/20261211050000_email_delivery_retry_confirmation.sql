-- Distinguish a confirmed Resend rejection from an interrupted/ambiguous send.
-- Existing failed records default to unconfirmed because the previous sender
-- marked network and response errors as failed without preserving that detail.
alter table public.email_deliveries
  add column failure_confirmed boolean not null default false,
  add column failure_confirmed_by uuid references auth.users(id) on delete restrict,
  add column failure_confirmed_at timestamptz;
