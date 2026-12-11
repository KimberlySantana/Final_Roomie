# Roomie project transfer handoff

Last checked: December 8, 2026

This handoff is for a new AI assistant with no previous conversation context. It records only facts confirmed by the repository, the Git history, and the team conversation. Items marked **Unknown** or **Not confirmed** must be checked before being described as complete.

## 1. Project

### Problem and users

Roomie is a BUS 4498 team-final web app for roommates who want a fair, practical chore plan. It is intended to consider each roommate's preferences, availability, and previous chore assignments so that the workload is balanced and scheduling conflicts are visible.

### What the app does today

- Shows a React/TypeScript dashboard with a Roomie visual design, household summary cards, sample chore rows, roommate cards, week navigation, and a review checkpoint message.
- Runs locally in demo mode without Supabase environment variables.
- Can initialize an optional Supabase browser client from local environment variables.
- Includes basic email/password sign-up, sign-in, sign-out, household listing, and household creation controls for backend testing.
- The `create_household` database function creates a household and makes the signed-in caller its active owner.
- Includes a UI control that invokes `generate-chore-plan`, but the planning database migration and Edge Function are documented as local foundation only and have not been deployed or applied by this setup.
- The planning workflow is designed to create drafts only. It must not create calendar events or send reminders without human approval.

The app is not yet a complete production chore planner. The dashboard still contains demonstration content, and invitations, editable chores, availability entry, preference entry, review actions, memory, calendar OAuth, and calendar synchronization are unfinished.

## 2. Where everything is

### Services and links

- **Public app link:** **Unknown / not confirmed.** No deployed public URL was found in the repository or the recorded conversation. The documented local URL is `http://localhost:5173` after `npm run dev`.
- **GitHub repository:** [KimberlySantana/roomie-chore-planner](https://github.com/KimberlySantana/roomie-chore-planner). The Git remote is `https://github.com/KimberlySantana/roomie-chore-planner.git`.
- **Supabase project:** project ref `qxrxoqxlzmqcbladauqu`; project URL `https://qxrxoqxlzmqcbladauqu.supabase.co`. The project is named `roomie-chore-planner` in the conversation.
- **Working copy:** `/Users/kimberlysantana/Desktop/AgentAIFinal` on branch `main`.

### Main files and folders

- `README.md` — local setup, current implementation status, migration notes, Skill synchronization, and suggested next steps.
- `PROJECT_TRANSFER.md` — this transfer handoff.
- `.gitignore` — excludes local environment files, credentials, build output, Supabase local files, OS files, editor files, and `AgentAIFinalDocuments/`.
- `.env.example` — safe environment-variable template; it contains the Supabase URL and a placeholder for the publishable key. It is not a secret file.
- `package.json` / `package-lock.json` — Node dependencies and scripts, including `npm run dev`, `npm run build`, and `npm run skill:sync`.
- `src/App.tsx` — the main dashboard UI and demo interactions.
- `src/index.css` — the existing visual style and responsive layout.
- `src/components/BackendSetup.tsx` — Supabase status, email/password auth, household creation/listing, and draft-generator test controls.
- `src/lib/supabaseClient.ts` — optional Supabase client initialized only from Vite environment variables.
- `src/types.ts` — frontend types used by the starter UI.
- `agent/skills/weekly-roommate-chore-scheduling/SKILL.md` — canonical, version-controlled Skill from the BUS4498 Skill Builder.
- `supabase/functions/generate-chore-plan/index.ts` — non-deployed server-side Edge Function foundation for draft generation.
- `supabase/functions/generate-chore-plan/skill/SKILL.md` — bundled copy of the canonical Skill used by the Edge Function.
- `supabase/functions/generate-chore-plan/deno.json` — Edge Function runtime/dependency configuration.
- `supabase/config.toml` — Supabase local/function configuration; it lists the bundled Skill as a static file.
- `scripts/sync-roomie-skill.mjs` — copies the canonical Skill into the Edge Function bundle.
- `supabase/migrations/20261209041654_roomie_backend.sql` — first identity and household schema, RLS, helper functions, profile trigger, and household-creation RPC.
- `supabase/migrations/20261209042223_roomie_backend_hardening.sql` — hardens the household-creation policies and adds explicit authenticated-role grants for the opt-in Data API setup.
- `supabase/migrations/20261209051226_roomie_planning_agent_foundation.sql` — proposed household-scoped planning tables, RLS, and grants for chores, availability, preferences, history, plans, plan assignments, and agent runs. README and agent docs say this has not been applied to the hosted project.
- `docs/database-design.md` — proposed full database design, household privacy model, RLS approach, explicit grant requirement, memory proposal, and calendar boundaries.
- `docs/agent-foundation.md` — design and status of the server-side Skill-loading and draft-generation foundation.

## 3. How the agent works

### Intended task

The agent should turn a household's chores, roommate availability, chore preferences, and previous assignment/completion history into a fair weekly schedule. It should balance effort, avoid unavailable times, explain assignments, identify conflicts, and identify unassigned chores.

### Skill

The Skill is `weekly-roommate-chore-scheduling`, created with the BUS4498 Skill Builder and stored at `agent/skills/weekly-roommate-chore-scheduling/SKILL.md`. It requires a weekly schedule marked **DRAFT FOR REVIEW**, assignment and due-date details, reasoning, workload totals, conflicts, and unassigned chores. It says to ask for missing essential information, never invent facts, never finalize without human approval, and never send reminders or add Google Calendar events without approval.

The canonical file is synchronized into the server bundle with:

```bash
npm run skill:sync
```

The server-side function reads the bundled Skill from a trusted file on every generation request and calculates a SHA-256 hash. The hash and Skill name are recorded in `agent_runs` and `plans`. The browser cannot provide replacement `skill` or `instructions` fields; the function rejects those fields.

### External tools and services

- **Supabase Auth/Data API:** email/password identity, profiles, households, membership, RLS, and explicit Data API grants.
- **Supabase Edge Functions:** intended server boundary for the planner; the current function is a non-deployed foundation.
- **OpenAI Responses API:** referenced by the Edge Function as the future AI model provider. The provider key must be a Supabase Secret, never a frontend variable or GitHub file.
- **BUS4498 Skill Builder:** source of the versioned scheduling Skill.
- **Google Calendar:** future integration named by the Skill and design documents; no calendar connection or event-writing code exists yet.

### Memory

Memory across sessions is a design requirement, not a completed feature. `docs/database-design.md` proposes an `agent_memories` table with explicit household/private scope, owner, source, retention, and deletion/archive behavior. The current planning migration does not create that table. Previous chore assignments in `chore_assignments` are intended to provide planning history and fairness context, but that table is also in the unapplied planning migration.

### Human checkpoints

The safety flow is:

1. The server generates a `draft` plan.
2. Roommates review and edit it.
3. An authorized member approves or rejects it.
4. Only an approved plan may enter calendar synchronization.

The planning migration defines a `review_plan` RPC for owner/admin approval or rejection, but that migration has not been applied to the hosted Supabase project. Therefore, the approval workflow is not yet deployed or usable in the live application. Calendar sync, reminder sending, and approved-plan writes also remain undeployed.

### Key decisions and reasons

- Use the household as the privacy boundary; every household-owned row should carry `household_id` so RLS is auditable.
- Require active membership for household data access; do not use editable user metadata for authorization.
- Use a security-definer membership helper to avoid circular RLS checks on `household_members`.
- Add explicit grants as well as RLS because this Supabase project uses opt-in Data API exposure for new tables.
- Load Skill instructions on the server, not from browser input, so a client cannot change the agent's rules.
- Record the Skill hash per run so a draft can be traced to the exact instructions used.
- Keep AI and calendar credentials server-side.
- Keep generated plans as drafts until a human reviews them.
- Preserve the existing UI design while adding only the backend test controls needed so far.

## 4. Where things stand

### Confirmed working or present

- The repository is connected to the GitHub `origin` remote above.
- Commit `61b6d87` is on `origin/main`; the local branch was verified synchronized after the push.
- The repository contains the starter UI, the first Supabase migrations, the planning migration, the canonical Skill, its bundled copy, the sync script, and the Edge Function foundation.
- The first two migrations are documented as applied to Supabase project `qxrxoqxlzmqcbladauqu`. They create `profiles`, `households`, and `household_members`, enable RLS, and support signed-in household creation.
- `.gitignore` excludes `.env.local` and other local credential/environment files. The repository contains only `.env.example` with a placeholder value.
- Static inspection confirms the Edge Function loads the bundled Skill per request, records its hash, rejects browser-supplied Skill instructions, validates household-scoped input, and only writes draft plans.
- The current Git worktree was clean when this handoff was created.

### Unfinished or not confirmed

- **Public deployment:** no public app URL is recorded; deployment status is unknown.
- **Planning database:** the planning migration is version-controlled but documented as not applied to the hosted Supabase project.
- **AI generation:** the Edge Function is not deployed, and the required provider secrets are not confirmed as configured. End-to-end AI generation has not been confirmed.
- **Planning inputs:** there is no completed UI/workflow for entering chores, recurring/date-specific availability, preferences, or assignment history.
- **Memory:** `agent_memories` is only proposed; no memory persistence or retention controls are implemented.
- **Invitations:** roommate invitation/acceptance flow is deferred.
- **Review workflow:** draft display, editing, approval, rejection, authorization, and audit behavior need implementation.
- **Calendar:** OAuth, server-side token storage, idempotent event creation, and calendar event records are not implemented.
- **Reminders:** not implemented and must remain blocked until approval rules are in place.
- **Two-household isolation test:** the policies and grants are present in code, but no completed two-user hosted test result is recorded in the repository.

### Test cases and results

| Test | Result | Evidence or next check |
| --- | --- | --- |
| Local branch clean and synchronized with GitHub | Passed at handoff creation | `main` matched `origin/main` at `61b6d87`; no uncommitted changes were reported. |
| Repository secret/environment audit before push | Passed | `.env.local` and credential files were excluded; only `.env.example` and placeholder text were present. |
| Local demo-mode startup | Supported by code/docs; latest runtime result not recorded here | Run `npm install`, then `npm run dev`, and open the Vite URL. |
| Supabase Auth sign-up/sign-in | UI and database foundation present; latest end-to-end result not recorded here | Configure local `.env.local`, ensure Auth email settings are known, then test with a non-sensitive test account. |
| Signed-in user creates a household and becomes owner | Migration/RPC and UI are present; hosted result is not independently recorded here | Run the auth test, create a household, and verify the membership row. |
| Different household cannot read another household | RLS policy design is present; executed two-user result is not recorded | Test with two separate accounts and two households; verify cross-household reads return no rows/errors as intended. |
| Skill loaded on every generation request and hash recorded | Confirmed by static code inspection and docs; hosted end-to-end result not recorded | Deploy/apply the planning foundation only after review, then invoke the function and inspect the returned hash and `agent_runs`. |
| Missing planning inputs produce `needs_input` | Implemented in the function source; hosted execution not confirmed | Test with no chores, missing availability/preferences, and unconfirmed empty history. |
| Draft-only safety boundary | Confirmed in source/design; approval/calendar behavior is not implemented | Verify the function creates only `draft` data and has no calendar/reminder side effects. |

## 5. Next steps for the final deliverable due Dec. 18

The order below follows the current foundation and the safety boundaries already chosen.

1. Transfer GitHub ownership/access to the personal account and verify the new account can clone, push, and manage repository settings. Do not expose or rotate credentials in chat.
2. Identify and record the real public deployment URL, if one exists; otherwise decide where the final demo will run.
3. Confirm the first two Supabase migrations and Auth settings in the personal Supabase project. Keep the project ref and URL aligned with the local `.env.example`/`.env.local` setup.
4. Apply and verify `20261209051226_roomie_planning_agent_foundation.sql` only after reviewing its RLS, explicit grants, and draft-only constraints.
5. Add safe app workflows for household chores, roommate availability, chore preferences, and assignment history. Keep all rows household-scoped and test RLS with two accounts.
6. Decide and implement the memory model, including household/private scope, visibility, retention, and deletion/archive controls. Add a versioned migration and explicit grants/RLS.
7. Synchronize the canonical Skill, deploy the Edge Function, and configure the server-only provider secret names through Supabase Secrets. Never put provider secrets in `.env.local`, frontend code, or Git.
8. Test draft generation with complete inputs and with missing inputs. Confirm the response is `DRAFT FOR REVIEW`, the Skill hash is recorded, known IDs/dates are respected, and no calendar/reminder side effect occurs.
9. Build the review queue and edit flow. Enforce that only an authorized household member can approve/reject and that the AI cannot bypass this checkpoint.
10. Add calendar OAuth and server-side token handling only after approval is working. Create events idempotently and record mappings in `calendar_events`.
11. Run the final checks: build, auth, household creation, cross-household isolation, input validation, Skill synchronization/hash traceability, draft review, rejection, approval, and calendar safety.
12. Update `README.md` and this handoff with the real deployment status, test results, and any remaining limitations before the Dec. 18 submission.

## 6. Setup, accounts, and secret storage

Only secret names are listed here; no key or password belongs in this file.

| Service/account | Use | Secret names and storage |
| --- | --- | --- |
| GitHub personal/team account | Public source repository and collaboration | GitHub authentication is handled outside the repository by the user's Git credential manager, browser login, or GitHub CLI. The exact personal-account setup is **not confirmed**. No GitHub token belongs in the repo. |
| Supabase project `roomie-chore-planner` | Auth, Postgres/Data API, RLS, migrations, and future Edge Functions | `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` belong in local `.env.local`, which is ignored by Git. The URL is also in `.env.example`; the publishable key value is not. |
| Supabase Edge Functions | Server-side planning boundary | `OPENAI_API_KEY` and `OPENAI_MODEL` are intended to be stored in Supabase Edge Function Secrets. Their configuration is **not confirmed**. |
| OpenAI API | Future model call from the Edge Function | Uses the server-side `OPENAI_API_KEY`; never expose it in frontend code or GitHub. |
| Google Calendar | Future approved-plan event creation | OAuth refresh/access tokens must be server-side or encrypted server-side storage. Provider, secret names, and storage implementation are **not yet decided**. |
| Supabase service role | Trusted server-only writes from the future Edge Function for plans and agent-run audit records | The `SUPABASE_SERVICE_ROLE_KEY` must remain in Supabase's server environment and must never be used in frontend code. Its hosted configuration is **not confirmed** and it is not present in the repository. |

User passwords are entered into Supabase Auth by the user and must not be copied into this handoff, committed, or pasted into chat.

## 7. Instructions and preferences to preserve

- Preserve existing files and the existing visual design unless a change is explicitly requested.
- Keep local environment files, credentials, secrets, and `AgentAIFinalDocuments/` out of the public repository. Preserve excluded files on the user's computer.
- Never print or request that the user paste keys or passwords into chat. Guide the user to enter secrets in the relevant local file, Supabase dashboard, or CLI prompt.
- Do not put AI credentials in frontend code or GitHub. Use Supabase Secrets for the server-side function.
- Do not accept Skill instructions from the browser. Load the versioned Skill from the trusted server bundle on every generation request and record its hash.
- Do not invent missing chores, preferences, availability, history, identities, or calendar facts. Return/ask for missing inputs.
- Treat the household as the privacy boundary. Use active-membership checks, RLS, and explicit Data API grants for every newly exposed table.
- Avoid circular membership-policy checks; use the established helper pattern or an equally safe reviewed design.
- Keep every generated plan in draft/review state until a human explicitly approves it. Never create calendar events or send reminders before approval.
- Do not create or change database tables, apply migrations, deploy, or push to GitHub unless the user explicitly asks for that action in the current task.
- Before any push, inspect the files, exclude environment/credential material, compare with the live remote, and stop if the remote has changed rather than force-pushing.
- When changing the canonical Skill, run `npm run skill:sync` and review both Skill copies before committing.
- Explain changes in beginner-friendly language and distinguish confirmed facts from proposals, assumptions, and tests that still need to be run.
