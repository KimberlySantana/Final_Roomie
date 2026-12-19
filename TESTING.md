# Roomie testing and readiness

Review run on 19 December 2026 UTC. Local checks passed and the single
profile-photo migration was applied to Roomie Staging. The post-apply dry run
was empty. No household records were changed and no emails were sent. Earlier
manual observations remain in the [historical log](docs/testing-legacy.md).

The staging bucket and policy definitions were checked through read-only
metadata queries. The authenticated role has the required Storage and
membership-helper grants without RLS bypass. Isolated SQL tests covered
household, outsider, former-member and anonymous access. A direct helper call
from the CLI's read-only query role was denied as expected for that role.
Real Storage API upload, replacement, deletion and cross-household access
still need verification with authorized test accounts.

## Manual photo acceptance

Use a designated test household with two active accounts and a third account
outside that household. Upload a non-sensitive test image from the first
account's profile, then verify the second account can see it and the third
cannot. Replace and remove only the test photo. With the Storage API, confirm
the second account cannot upload, replace or delete the first account's path,
and an unauthenticated request cannot read the private object. Keep session
tokens out of logs and screenshots.

## How to run

From the repository root with Node 22 installed, run

```sh
npm ci
npm test
npm run build
npm run lint
npm run benchmark:scheduling
```

The JavaScript suite uses local fixtures and does not call OpenAI or Resend.
For the SQL checks, use a fresh, disposable, unlinked local Supabase instance
with all migrations applied. Run each of the following against its local
Postgres connection only. Set `LOCAL_DATABASE_URL` privately in your shell.

```sh
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/weekly_voting_fairness.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/ai_chore_assignment_mode.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/chore_accountability_reminders.sql
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/profile_photos_private_storage.sql
```

The SQL files use transactions and roll back their fixtures. Never point these
commands at shared staging or production. The review ran the SQL against an
isolated PostgreSQL-compatible engine with minimal Auth and Storage shims.
The photo suite checks bucket settings, household visibility and ownership
restrictions. A full local Supabase stack and hosted end-to-end tests are
separate checks.
The photo SQL test enables direct deletion only inside its rolled-back
transaction on disposable metadata fixtures. Use the
[Storage API](https://supabase.com/docs/guides/storage/management/delete-objects)
for real file deletion and upload checks.

## Five normal cases

### 1. Household setup and starter chores

**Inputs** A test household named Sunset House, with Kitchen and Trash starter
chores selected. Use a separate test account for joining by invite code.

**Steps** Create the household, select the two presets, then inspect the Chore
Board. In a second session, join with the invite code and switch between
households.

**Expected** The selected chores have dates and effort estimates and remain
unassigned for Roomie. Joining and switching show only the selected household.

**Actual** The household response-shape and starter-row tests passed, including
deduplication and the existing assignment schema. The real signup, invite and
switching UI still needs a manual check with authorized test accounts.

### 2. Rule-based and AI-assisted scheduling

**Inputs** Two active roommates, a weekly 30-minute Kitchen chore, daily
09:00–10:00 UTC availability and a 21–27 December 2026 planning window. First
prefer the chore for one roommate and mark the other neutral. Then make both
prefer it and supply a tradeoff.

**Steps** Generate a draft for each set of inputs. Review the source label,
assignment, date and explanation. Check any weekday mentioned against the
displayed date. Leave the draft unapproved until reviewed.

**Expected** The clear choice is rule-based. Competing preferences can use an
AI-assisted candidate with a readable explanation. Both respect availability
and remain drafts.

**Actual** Scheduler and planning-insight unit tests passed for clear choices,
competing preferences, candidate validation and explanation cleanup. The
candidate decision was simulated. A fresh authenticated provider run remains
a manual check.

### 3. Weekly voting and final approval

**Inputs** An owner, an active member and a draft for 21–27 December 2026.
The member changes an approve vote to request changes. The owner edits the
assignment, then reviews the new revision.

**Steps** Cast and change the vote, edit the date, check voting progress,
then approve the current revision as the owner.

**Expected** One current vote per member, a new revision clears visible votes,
and only the owner or admin can finalize. Approved assignments appear on the
Chore Board.

**Actual** The isolated weekly voting SQL suite passed for vote replacement,
revision changes, stale-request rejection, permissions and approval. The
multi-browser UI and resulting live board still need a manual check.

### 4. Workload and completion accountability

**Inputs** A 30-minute hard chore previously assigned to one roommate, plus
completed, open, skipped and future assignments. Use the 28-day history window.

**Steps** Review workload history and completion rate on the dashboard and
profile. Complete and reopen an assigned chore in an isolated test household.

**Expected** History includes minutes, difficulty and prior assignees.
Completion records the acting user and time. Skipped and future work do not
inflate the due-window completion rate.

**Actual** Fairness and accountability unit tests and isolated SQL tests passed,
including actor/timestamp enforcement, reopening, history retention and legacy
backfill. Verify the rendered dashboard and profile manually.

### 5. Reminder preview and approval

**Inputs** An assigned upcoming chore, its active roommate and a draft with a
subject and friendly message. Use test addresses only in any authorized manual
session.

**Steps** Prepare the reminder, inspect recipient, subject and message, edit the
draft, and review it as an owner or admin. Stop before Send.

**Expected** The preview is visible, edits require fresh approval, and a member
cannot approve or send. No email is sent during this review.

**Actual** Reminder-policy, approval-hash and isolated database permission tests
passed. The full authenticated preview and approval UI remains a manual check.
No real Resend request was made.

## Three edge cases

### 1. No feasible schedule

**Inputs** A chore due in the requested week with no available window, or
multiple chores whose combined minutes exceed the available capacity.

**Steps** Run the scheduler validation with those fixtures. Also try an
invalid date or an assignment outside the requested range.

**Expected** Return a specific clarification or reject the invalid assignment.
No valid plan is silently invented and no unavailable time is assigned.

**Actual** Scheduler tests passed for insufficient availability, joint capacity,
strict dates and invalid proposals. No provider call is needed for impossible
input. Manual confirmation of the clarification screen remains useful.

### 2. Stale revision or unauthorized household

**Inputs** A vote for an older revision, a nonmember requesting the plan, and
an attempt to forge a completion actor.

**Steps** In the isolated SQL tests, switch the simulated authenticated user,
revise the plan and try the stale vote and cross-household actions.

**Expected** Stale and unauthorized requests are rejected, other households'
records stay hidden, and completion uses the authenticated actor.

**Actual** The isolated voting and accountability SQL suites passed these
permission and spoofing checks. No shared household was modified.

### 3. Changed, duplicate or uncertain email

**Inputs** An approved payload with a changed recipient, subject or message,
a previously sent delivery, and a delivery still marked sending.

**Steps** Run the approval-payload and reminder-policy tests. Check the isolated
reminder uniqueness constraints. Do not invoke Resend.

**Expected** Changed content requires approval again. Sent deliveries are
deduplicated and uncertain deliveries cannot be retried. Rejected proposals
cannot be sent.

**Actual** The local approval, retry-policy and reminder tests passed, as did
the isolated SQL reminder uniqueness checks. No provider delivery was tested.

## Efficiency measurement

The [benchmark](docs/scheduling-efficiency.md) ran six identical local scenarios,
30 iterations per policy. The always-consult reference made 150 stub calls and
the hybrid scheduler made 60, a 60% reduction in simulated calls. There were
zero provider calls. This does not measure real token use, latency or costs.

## Remaining manual checks

- With authorized test accounts, verify signup confirmation, household joining
  and switching, preference and availability persistence, and household isolation.
- Generate a real draft for a test household, review explanations and voting,
  approve as an owner or admin, and verify the Chore Board and completion history.
- Review the reminder preview and approval flow without sending. A real delivery
  test requires separate authorization and an approved recipient and sender.
- Confirm the published Pages workflow and Supabase Auth redirect configuration
  after the documentation release. Static HTTP success alone does not verify
  authenticated browser behavior.
