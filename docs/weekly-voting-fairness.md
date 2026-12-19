# Weekly voting and fairness

The migration and updated scheduler are deployed to Roomie Staging
(`rgyfypwxkdsybhppliiz`). The matching frontend is included in this repository.

## Behavior

- Active members of the plan's household can approve the draft or request
  changes, optionally adding up to 1,000 characters of feedback. A member can
  change their vote until the plan is reviewed.
- Votes are advisory. Only an active household owner or admin can make the
  final approval or rejection. Approval still runs the availability checks and
  creates the actual chore assignments.
- Changes to assignments, the plan dates, or displayed chore details advance
  the draft revision. Previous votes remain in the database for audit and
  disappear from the current revision. A stale vote, edit, or final review is
  rejected by the server.
- Workload history shows the last 28 calendar days by due date. Assigned
  totals include completed work and earlier assignments that were reassigned.
  New assignments capture difficulty and preference at assignment time.
  Older rows use current labels and preferences as estimates when available.
- The scheduler considers recent minutes, repeat chores, difficult work and
  avoided work. These are fairness considerations alongside preferences and
  the existing hard availability rules. The model receives the same context
  when a tradeoff needs judgment.

## Deployment order

The confirmed migration is `20261218010000_weekly_voting_fairness.sql`.
The staging migration ledger records it as applied and the subsequent dry run
reports no pending migrations. The migration adds tables, nullable snapshot
columns, triggers and RPCs without rewriting existing household rows.

The deployed `generate-chore-plan` is active with JWT verification enabled.
Release the matching frontend when authorized to expose voting and history.
The new frontend uses `review_plan_revision`. The legacy
`review_plan` remains available for unvoted plans. Once any vote exists,
review must use the updated app and its revision-aware RPC. Resend needs no change.

## Verification

Run `npm test`, `npm run build`, and `npm run lint`. The SQL checks in
`supabase/tests/weekly_voting_fairness.sql` are transactional and intended
only for an isolated local database with all migrations applied. Run them
with `psql -v ON_ERROR_STOP=1 -f supabase/tests/weekly_voting_fairness.sql`
against that local database. They cover membership isolation, vote changes,
revision resets, stale edits and reviews, final approval, snapshots and
reassignment history.

In a designated test household, have two members vote, change a vote, edit the
draft and confirm the votes reset. Verify the owner or admin can still approve
the revised plan and see assignments on the chore board. Check the profile
history and the Resend preview without sending email.
