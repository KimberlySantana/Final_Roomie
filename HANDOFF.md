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

## Professor’s grading guide

### Access the published application

1. Open [Roomie on GitHub Pages](https://kimberlysantana.github.io/Final_Roomie/).
   The public page returned HTTP 200 on 19 December 2026 UTC. This checks page
   availability only. Signed-in grading access still needs to be confirmed.
2. Select **Sign in** and enter the dedicated grading account credentials
   provided privately by the team. Use the household selector in the sidebar
   to choose **Grading House** if more than one household is listed.
3. Use the navigation to open **Roommates**, **Availability Calendar**,
   **Chores**, **AI Plan Review** and **Notifications**. The guide below uses
   the designated test household. Do not edit a personal household or send
   email during grading.
4. For the voting and preferences checks, use a second dedicated member
   account in a separate browser profile or private window. An owner or admin
   must perform final plan approval. Ask the team for access if either account
   or the test household is missing.

### Team preparation before grading

The repository does not confirm that grading accounts have been created or
shared. The team still needs to complete these steps.

- Create dedicated email/password test accounts with access to their
  confirmation inboxes. Confirm each account if email confirmation is enabled.
  Check that the Pages URL is allowed in Supabase Auth redirect settings.
- Create **Grading House** with a dedicated owner account and invite the
  dedicated member account. Confirm the owner role, active membership and
  sign-in from the published site. Prepare availability, preferences and a
  few test chores for the demonstrations below.
- If testing household isolation, prepare a third dedicated account outside
  Grading House. A separate fresh account without a household is useful for
  testing first-time setup in a separate test household.
- Share the account email addresses and passwords with the professor through
  an institution-approved private channel or password manager. Never put
  credentials, confirmation links or session tokens in this file, GitHub,
  screenshots or public messages.

The cases below are safe to demonstrate only in the designated test
household. Creating drafts, votes and completions changes its records. Use
today through the next six days for the planner’s window. For example, a run
on 21 December 2026 covers 21–27 December. Adjust example due dates to the
current window when grading. Stop before any **Send** action.

The recorded results come from [TESTING.md](TESTING.md) and the
[historical manual log](docs/testing-legacy.md). A passed automated check
does not establish that the published signed-in workflow passed.

### Five normal test cases

#### 1. Household setup and starter chores

**Prerequisites** A fresh dedicated account with no household, plus a second
dedicated account for joining.

**Test data** Household name **Grading Setup Test**. Select the **Clean kitchen
counters** and **Take out trash and recycling** starter chores.

**Steps**
1. Sign in with the fresh account and create Grading Setup Test with those presets.
2. Open Chores and inspect both entries.
3. In a separate browser profile, sign in as the second account and join using
   the invite code shown to the owner. Select the household in the sidebar.

**Expected** The two chores have effort estimates and staggered due dates.
They remain unassigned for Roomie until a human approves a plan. The member
sees only the selected household’s data.

**Actual** Starter-row and household response-shape tests passed in the
testing guide. Full published signup, joining and switching still need the
dedicated-account check.

#### 2. Scheduling and availability

**Prerequisites** An owner and active member in Grading House. Each can edit
their own availability and preferences.

**Test data** A weekly **Kitchen reset**, 30 minutes, due tomorrow. Both
roommates mark tomorrow’s weekday Available and prefer the chore. Add the
planning note “One roommate has exams later this week” if a tradeoff needs
context.

**Steps**
1. Save each roommate’s availability and preference in their own session.
2. As owner, open AI Plan Review and generate a draft.
3. Inspect the assignee, due date, explanation and any clarification request.
   Leave the draft unapproved for review.

**Expected** The proposed date and assignee satisfy availability and capacity.
Clear choices may use a Rule-based explanation. Competing choices can use an
AI-assisted explanation or request missing information. The draft does not
change the Chore Board until approved.

**Actual** Scheduler and explanation tests passed with simulated decisions.
The historical live test generated and approved two assignments, but one
weekday explanation was incorrect. A fresh live provider run remains manual.

#### 3. Weekly voting and final approval

**Prerequisites** An owner, an active member and a pending draft from case 2.
The assignee must also be available on another date in the planning window.

**Test data** The current draft revision. The member first selects **Approve
draft**, then **Request changes** with feedback “Please move Kitchen reset.”

**Steps**
1. In the member’s session, save the first vote and then update it with the
   feedback. Inspect the voting progress.
2. As owner, edit the assignment to another available date and save the
   revision. Check that earlier votes are cleared.
3. Review the new revision and approve it as owner. Open Chores.

**Expected** Each member has one current vote per revision. Editing resets
visible votes. Votes are advisory and only an owner or admin finalizes the
plan. Approved assignments appear on the Chore Board.

**Actual** The isolated voting SQL suite passed vote replacement, revision,
stale-request, permission and approval checks. The multi-session published
workflow remains a manual check.

#### 4. Completion, availability and fairness history

**Prerequisites** An assigned test chore and an active roommate who can
complete it. For history, use the seeded test household.

**Test data** A 30-minute hard chore due today, assigned to the member. Mark
one weekday Available and another Unavailable. Use the 28-day completion
summary.

**Steps**
1. Save availability and refresh the calendar.
2. Complete the assigned chore as the member. Inspect its completion details
   and the dashboard and roommate profile summaries.
3. Review the workload history and, if appropriate, reopen the test chore to
   inspect the history.

**Expected** Availability persists. Completion records the acting user and
   time. History retains assigned minutes, difficulty and prior work. The
   rate counts due work in the last 28 days and excludes future and skipped
   chores.

**Actual** The historical log verified availability after refresh and a chore
changing from Open to Complete. Fairness and accountability unit and isolated
SQL tests passed, including actor, timestamp and reopening checks. Current
published displays still need a manual check.

#### 5. Reminder preview and approval

**Prerequisites** An owner or admin and an upcoming or overdue assigned test
chore with a dedicated test recipient.

**Test data** **Kitchen reset**, due tomorrow. Subject **Reminder: Kitchen
reset**. Message **Hi, your kitchen reset is due tomorrow. Thanks for helping!**

**Steps**
1. Open Notifications, select the test chore under Chore email reminders and
   prepare the reminder.
2. Review the recipient, subject and message. Edit the text and record approval
   as the owner or admin if demonstrating approval.
3. Stop before **Send approved reminder**. Reject the proposal if cleanup is
   needed.

**Expected** The preview shows the exact payload. An authorized human approves
it, and editing requires fresh approval. No email is sent during this check.

**Actual** Reminder-policy, approval-payload and isolated database permission
tests passed. The authenticated preview and approval interface still needs a
manual check. No Resend delivery was tested.

### Three edge cases

#### 1. No feasible schedule

**Prerequisites** A test household with a due chore and no available window
for any active member in the planning period.

**Test data** **Bathroom cleanup**, 30 minutes, due tomorrow. Both members
mark that weekday Unavailable and have no other available day in the window.

**Steps**
1. Save the test availability for both members.
2. Generate a draft in AI Plan Review and inspect the clarification message.

**Expected** Roomie requests specific availability or other missing input.
It does not assign unavailable time or change an approved plan.

**Actual** Scheduler tests passed for insufficient availability, capacity
and strict dates. The older live log recorded a date-range rejection after
an invalid AI proposal, with the prior plan intact. The current published
clarification screen remains a manual check.

#### 2. Stale revision and household access

**Prerequisites** An owner and member in Grading House, plus a dedicated
outsider account.

**Test data** A pending draft open in both member and owner sessions. The
owner changes an assignment after the member opens the draft.

**Steps**
1. Save a vote from the member’s older view after the owner saves the edit.
2. Refresh and inspect the current revision and vote count.
3. Sign in as the outsider and check the household selector and visible data.

**Expected** A stale vote cannot change the new revision. The outsider
cannot view or vote on Grading House. A fresh vote is possible for the active
member.

**Actual** The isolated voting and accountability SQL suites passed stale
revision, cross-household and actor-permission checks. The multi-browser
published scenario remains manual.

#### 3. Changed or duplicate email

**Prerequisites** An owner or admin, an approved test schedule or reminder
proposal, and no authorization to send a real email.

**Test data** Change the subject from **Reminder: Kitchen reset** to
**Kitchen reset tomorrow** after approving the preview. Duplicate and
uncertain-delivery states are covered by isolated test fixtures.

**Steps**
1. Prepare and approve the test preview, then edit its subject or message.
2. Verify that the interface asks for approval again. Do not press Send.
3. Review the recorded automated results for duplicate and uncertain
   delivery. Do not create a real delivery to test these states.

**Expected** Changed content requires fresh approval. A successful delivery
cannot be duplicated, an uncertain delivery cannot be retried, and rejected
proposals cannot be sent.

**Actual** The approval-payload and reminder-policy tests and isolated
reminder uniqueness checks passed. No real delivery or duplicate send was
attempted. The published edit-and-reapprove flow remains manual.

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
  
## Login App
  Website username Login: roomietestdummy@gmail.com password: Roomietestdummypw14
  Website username: kimberlys10k@gmail.com password: Roomietestdummypw20

