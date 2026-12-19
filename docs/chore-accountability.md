# Chore accountability and reminders

The board groups upcoming, overdue, completed, unassigned and skipped chores.
Profiles and the dashboard show completion rates for assigned chores due in the
last 28 days through today. Future, skipped and released assignments are excluded.
Rates describe completion of assigned work. The activity history separately
records the person who performed the completion or reopening action.
Completed assignments removed from the board remain represented by their history
snapshots.

Completion timestamps and actors are recorded by the database. Existing completed
assignments are copied to history with their recorded timestamp where available.
The migration leaves the actor unknown for older records. History snapshots
remain after an assignment is removed.

## Reminders

An active roommate can prepare a reminder for an assigned or missed chore.
The recipient is the assigned active roommate. A draft remains private until
submitted for admin review. An owner or admin reviews the recipient, subject
and message, approves the exact content, and explicitly sends it. Edits require
approval again. A reminder can be delivered once per assignment in each
upcoming or overdue phase, using the server's UTC date. A changed assignment
requires a fresh proposal. Uncertain deliveries remain blocked and confirmed
failures follow the existing Resend retry procedure.

## Required rollout

The migration and updated `send-roomie-email` function are already deployed to
Roomie Staging. Release the matching frontend through GitHub Pages when ready.
For a different project, use the following order.

1. Confirm the Roomie Staging project and migration ledger, then dry-run
   `20261218030000_chore_accountability_reminders.sql`. Apply it only after
   reviewing the pending list and obtaining deployment approval.
2. Redeploy only `send-roomie-email` with JWT verification enabled. The updated
   function expects the new columns, so apply the migration first.
3. Release the matching frontend. Existing Resend secrets and sender settings
   remain in Supabase Secrets. No new secret is required.

No change to `generate-chore-plan` is required for this feature.

## Checks

Run `npm test`, `npm run build` and `npm run lint`. The transactional
`supabase/tests/chore_accountability_reminders.sql` checks actor and timestamp
enforcement, history retention, household isolation, draft privacy and duplicate
proposal protection. Run it only against an isolated database with all
migrations applied. Test reminders in a designated household after deployment
approval. Sending requires separate human approval and an explicit send action.
