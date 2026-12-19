# Let Roomie assign

Add Chore and Edit Chore offer manual assignment and Let Roomie assign.
The latter records a due date and leaves the chore unassigned. The scheduler
proposes only occurrences due in the requested period and respects availability,
existing assignments, workload and preferences. The normal weekly voting and
owner/admin approval flow still applies. No assignment is created until approval.

Changing an assigned, incomplete chore to Roomie releases that occurrence and
keeps its previous assignee in the history. Other assignments remain intact.
Completed chores cannot be released. Changing a Roomie-managed chore to manual
stops future AI scheduling for that chore. Existing chores retain their
previous scheduling behavior until their mode is explicitly changed.

## Deployment order

The migration and updated scheduler are already deployed to Roomie Staging.
Release the matching frontend when ready. For a different project, use the
following order.

1. Review and apply `20261218020000_ai_chore_assignment_mode.sql` after
   confirming the migration ledger and dry run. The migration adds mode fields,
   a permission-checked RPC and approval guards, and preserves existing rows.
2. Deploy the updated `generate-chore-plan` Edge Function with JWT verification
   enabled. It reads the new mode fields. Pause plan generation between the
   migration and function deployment so the older scheduler cannot create drafts
   using the previous rules.
3. Release the matching frontend. Until the migration is present, the live
   frontend disables the Roomie option and continues loading existing chores.

No Resend function or secret changes are required.

## Validation

Run `npm test`, `npm run build`, and `npm run lint`. The transactional tests in
`supabase/tests/ai_chore_assignment_mode.sql` and
`supabase/tests/weekly_voting_fairness.sql` are for an isolated local database
with the migrations applied. They roll back their fixtures.
