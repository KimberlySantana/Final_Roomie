# Roomie handoff

## Project and links

Roomie is the BUS 4498 roommate chore-planning project. The app combines
household management, availability, preferences, fair weekly planning, human
review and optional email reminders.

- [GitHub repository](https://github.com/KimberlySantana/Final_Roomie)
- [Published Roomie site](https://kimberlysantana.github.io/Final_Roomie/)
- [GitHub Actions runs](https://github.com/KimberlySantana/Final_Roomie/actions)
- [Roomie Staging dashboard](https://supabase.com/dashboard/project/rgyfypwxkdsybhppliiz)
- [Testing guide](TESTING.md) and [historical test log](docs/testing-legacy.md)

The previous release review found the Pages entry point available and both Edge
Functions active with JWT verification. A static site response does not verify
sign-in or the full browser workflow. The current migration status is recorded
in the release section below.

## Local setup

1. Install Node 22 and run `npm ci` from the repository root.
2. Copy `.env.example` to `.env.local`. Set
   `VITE_SUPABASE_PUBLISHABLE_KEY` to the Roomie Staging public publishable key.
   The matching URL is in the example file. The public key is also in the
   Pages workflow. Keep local configuration out of Git.
3. Run `npm run dev` and open the URL printed by Vite. Without the two Vite
   variables, Roomie opens its local demo with sample data.
4. Sign in with an authorized test account for the shared project. Create a
   household or join one with its invite code. Use the sidebar to switch
   between memberships.

Never put service-role keys, provider keys, passwords or access tokens in
Vite variables, source files or Git. Only the Supabase publishable key belongs
in the browser.

## Functionality and feedback coverage

| Requirement | Implementation |
| --- | --- |
| Simpler setup | Optional starter chores and editable defaults. Roomie-assigned chores remain unassigned until approval. |
| Meaningful AI decisions | Server rules enforce dates, availability and capacity. Clear choices avoid model calls. The model compares feasible candidates using preferences, workload, history and special circumstances. It can request clarification. |
| Explainability | New explanations identify Rule-based or AI-assisted decisions and omit internal identifiers. Older explanations retain a generic label when provenance is unknown. |
| Weekly voting | Active members can change one advisory vote per revision. Revisions reset visible votes. An owner or admin makes the final decision. |
| Fairness and accountability | History tracks assigned and completed minutes, difficulty, previous assignments and completion events. Profiles and the dashboard show 28-day completion rates. |
| Household access | Membership checks, row-level security and server-controlled operations scope data to the active household. |
| Profile photos | The private Storage bucket permits users to manage their own photo and active household members to view it. The migration is applied on Roomie Staging. |
| External tool | Resend sends approved email previews and reminders through the Edge Function. The built-in Availability Calendar remains available. |

The mapping reflects the requirements and feedback recorded in the project
files. No separate grading rubric was found in the repository.

## Agent and skill

`generate-chore-plan` reads the authorized household snapshot, checks required
inputs and constructs feasible schedules. It chooses a rule-based result when
there is a clear choice. For unresolved tradeoffs it asks the model to select
a validated candidate and explain each choice, or request clarification.
The function saves a draft for review. It never approves a plan or sends email.

The canonical skill is
[weekly-roommate-chore-scheduling](agent/skills/weekly-roommate-chore-scheduling/SKILL.md).
The Edge Function includes synchronized Markdown and TypeScript copies under
`supabase/functions/generate-chore-plan/skill/`. After changing the canonical
skill, run `npm run skill:sync`, review the generated copies and rerun tests.
The server records the skill hash for each run and the model on successful runs.

## History and memory

Chore assignments, reassignment snapshots, votes and completion events are
persisted in household-scoped tables. The scheduler uses recent history and
workload to inform fairness. Legacy records may lack historical difficulty or
preference snapshots. Any inferred values are estimates.

Persistent agent memory across sessions is a proposed extension. There is no
implemented `agent_memories` store or general autonomous memory. See
[database design](docs/database-design.md) for the proposed privacy and
retention boundaries.

## Human approval and external integrations

- A plan remains a draft until an active household owner or admin approves it.
  The server rechecks availability and other restrictions. Votes are advisory
  and stale revisions cannot be approved.
- `send-roomie-email` previews recipients, subject and message. An owner or
  admin must explicitly approve the exact payload before sending. Edits require
  fresh approval. Delivery records and unique keys block duplicate successful
  sends and uncertain retries.
- Resend uses `RESEND_API_KEY` in Supabase Edge Function Secrets. Set
  `RESEND_FROM_EMAIL` only for an authorized sender. The default testing sender
  has Resend recipient restrictions. Test a real delivery only with separate
  authorization and an approved recipient.
- The scheduler uses `OPENAI_API_KEY` and `OPENAI_MODEL` in Supabase Secrets.
  Optional pricing settings are documented in
  [scheduling efficiency](docs/scheduling-efficiency.md). Provider secrets never
  belong in the frontend.
- Google Calendar OAuth and external event synchronization are not used.
  The built-in weekly availability calendar is household data.

## Efficiency evidence

`npm run benchmark:scheduling` ran six comparable local scenarios 30 times
per policy. The always-consult reference made 150 stub calls and the hybrid
scheduler made 60. That is a 60% reduction in simulated calls. The benchmark
made zero provider calls, so it establishes no real cost savings or provider
latency improvement.

Runtime planning metrics are stored in `agent_runs.input_summary`. They include
call attempts, response time, token usage and estimated cost when usage and
configured rates are available. Missing measurements remain unavailable.

## Release and verification

The existing Pages workflow builds and publishes `dist/` on pushes to `main`.
It uses the verified public Supabase configuration. Pages is already active.
A repository maintainer may need to restore the Pages source if it is disabled.
Confirm the Pages URL is allowed under Supabase Auth redirect settings.

On 19 December 2026 UTC, the Staging dry run listed only
`20261218040000_profile_photos_private_storage.sql`. That migration was applied
successfully to `rgyfypwxkdsybhppliiz`. The ledger now has 12 matching versions
and the post-apply dry run reports no pending migrations. The earlier
unapplied photo migration was moved after the latest applied version without
changing its SQL. Confirm its history separately in any other environment.

`generate-chore-plan` version 14 and `send-roomie-email` version 3 remain active
with JWT verification. Neither function was redeployed for this migration.
The photo bucket is private with a 5 MiB limit and JPEG, PNG and WebP types.
Staging has four authenticated-only policies for household reads and
owner-scoped writes. The authenticated role has the required Storage and
helper privileges and does not bypass RLS.

To recheck the ledger from the repository root, run

```sh
supabase migration list --remote=rgyfypwxkdsybhppliiz
supabase db push --dry-run --remote=rgyfypwxkdsybhppliiz
```

The post-apply dry run should be empty. Use a designated test household to
check real photo upload, replacement and removal, household visibility, and
cross-household denial. These Storage API checks remain manual.

For a future authorized backend release, confirm the project ref
`rgyfypwxkdsybhppliiz`, review the migration list and dry run, and stop on
unexpected migrations. Apply only approved migrations before deploying their
dependent functions. Never reset the shared database or alter household data.
See the [scheduler runbook](docs/hybrid-scheduler-deployment.md) and
[accountability runbook](docs/chore-accountability.md).

## Known limitations and next checks

- The 57 JavaScript tests, build, lint and isolated SQL suites passed. The
  build reports a nonblocking bundle-size warning.
- The isolated SQL tests used a PostgreSQL-compatible engine with Auth and
  Storage shims. They verified the private bucket settings and owner,
  household, outsider and former-member permissions.
  Full Supabase local-stack behavior and authenticated browser flows require
  separate verification.
- No live model or Resend delivery was invoked in this review. Verify the
  authenticated planning, voting and reminder preview flows with authorized
  test accounts. Real email delivery requires separate approval.
- Free-text model explanations may still contain factual errors. Review any
  weekday claims against the displayed due dates. The historical test log
  recorded one weekday mismatch.
- Confirm sign-up redirect URLs and the latest Pages workflow after any
  release. Review [TESTING.md](TESTING.md) for manual checks.
- A credential-pattern scan of the current files and Git history found no
  private-key or provider-secret matches. This scan cannot establish that
  every possible credential format is absent.
