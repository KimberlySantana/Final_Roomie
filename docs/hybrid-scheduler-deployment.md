# Hybrid scheduler deployment

## Staging and migration history

The linked Roomie Staging project is `rgyfypwxkdsybhppliiz`. The CLI labels its
environment `production`, so confirm the project reference before every remote
command. As of December 18, the ledger includes
`20261218000000_validate_plan_availability.sql`. The scheduler is deployed and
the team confirmed live generation, approval, and dashboard display.

The repository's `20261209051226` file had diverged from the applied SQL.
The local file has been restored from the archived SQL after comparing its
statements with the staging migration ledger. The restoration changes no
staging records or migration history. The archive remains in
`supabase/history/20261209051226_roomie_planning_agent_foundation.applied.sql`
for auditing. The replay helper checks the migration names and hashes and
stages an unlinked copy. Review the ledger and update the helper when migrations
change.

## Optional isolated replay

With Docker and the Supabase CLI available, run these commands from `Final_Roomie`
to prepare a fresh local replay.

```sh
node scripts/stage-scheduler-migration-replay.mjs
```

Change into the printed `work/scheduler-replay-*` directory. Run
`supabase init`, confirm the generated local project ID and ports do not
conflict with another local stack, and set `[db] major_version = 17` in that
directory's new `supabase/config.toml`. Then run `supabase start` there. This
initializes a separate local database from the staged migrations. Do not link
the replay directory or run any remote command from it. The release review
replayed all migrations in an isolated PostgreSQL engine and passed the voting,
assignment, accountability and private profile-photo SQL tests. A full Supabase
Docker stack was not exercised in that review.

## Remote preflight

From the original `Final_Roomie` directory, run

```sh
supabase migration list --remote=rgyfypwxkdsybhppliiz
supabase db push --dry-run --remote=rgyfypwxkdsybhppliiz
npm run skill:sync
npm test
npm run build
npm run lint
```

Review the synchronized skill files. The 19 December photo migration was
applied to Roomie Staging, and the post-apply dry run listed no pending
migrations. Stop and review any unexpected migration before applying changes.
Confirm a current backup and recovery plan with the project owner.
The secret names `OPENAI_API_KEY` and `OPENAI_MODEL` were present at review time.
Their values and model compatibility were not tested. Keep them in Supabase
Secrets. No Resend deployment is needed for this scheduler change.

The read-only check found two already-scheduled items among pending plans.
Approving those items will be blocked by the new duplicate check. Review or
regenerate the affected drafts against current assignments. Existing household
rows are retained. The validation also checks active membership, active chores,
date bounds, time zones and available time at approval. Manual unlinked
assignments remain supported. Client attempts to create or change a plan link
directly are rejected, while the existing server-side review RPC can create it.

## Apply only after explicit approval

The availability migration is already applied to Roomie Staging. For future
changes, obtain authorization and review the exact pending migration list
before using the following commands.

```sh
supabase db push --remote=rgyfypwxkdsybhppliiz
supabase migration list --remote=rgyfypwxkdsybhppliiz
supabase functions deploy generate-chore-plan --project-ref rgyfypwxkdsybhppliiz
supabase functions list --project-ref rgyfypwxkdsybhppliiz
```

Confirm the migration is recorded and `generate-chore-plan` is active. Keep JWT
verification enabled. Release the matching frontend build through the team's
normal hosting process after review. Do not deploy `send-roomie-email` or apply
other migrations for this change.

## Acceptance checks

Use a designated test household and authorized test accounts. Creating drafts
and approving a plan writes records, so obtain approval for those test writes
first. Check a clear preference with equal workload, competing preferences,
unequal workload and special circumstances. Verify clear choices avoid a model
call, tradeoffs produce reasons, and insufficient availability requests input.
Try approving a draft that conflicts with an existing assignment or whose
availability has changed. Confirm a member cannot approve and an owner or admin
can approve a valid draft. Check that direct client writes cannot attach a plan
ID, household data stays isolated, and manual assignments and completion still
work. Check the built-in calendar and Resend preview without sending email.

If a release fails, stop further rollout and inspect logs. Plan a reviewed
forward migration for database fixes and redeploy the last known working
function or frontend as needed. Do not reset the shared database, edit applied
migrations or delete household data.
