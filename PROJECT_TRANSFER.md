# Roomie project transfer handoff

Last checked: December 18, 2026

This handoff is for a new AI assistant with no previous conversation context. It records only facts confirmed by the repository, the Git history, and the team conversation. Items marked **Unknown** or **Not confirmed** must be checked before being described as complete.

## 1. Project

### Problem and users

Roomie is a BUS 4498 team-final web app for roommates who want a fair, practical chore plan. It is intended to consider each roommate's preferences, availability, and previous chore assignments so that the workload is balanced and scheduling conflicts are visible.

### What the app does today

- Shows a React dashboard with a Roomie visual design, household summary cards, chore rows, roommate cards, week navigation, and a review checkpoint.
- Runs locally in demo mode without Supabase environment variables.
- Can initialize an optional Supabase browser client from local environment variables.
- Includes basic email/password sign-up, sign-in, sign-out, household listing, and household creation controls for backend testing.
- The `create_household` database function creates a household and makes the signed-in caller its active owner.
- The UI invokes `generate-chore-plan`. The planning and availability migrations are applied to Roomie Staging, and the scheduler is deployed. The team confirmed live generation, approval, and dashboard assignment display.
- The planning workflow is designed to create drafts only. It must not create calendar events or send reminders without human approval.

The app includes household joining and switching, chore and availability editing, preference entry, plan review, and Resend email approval. Persistent agent memory remains a proposed feature.

## 2. Where everything is

### Services and links

- **Public app link:** [Roomie on GitHub Pages](https://kimberlysantana.github.io/Final_Roomie/). The published site responds successfully. Start locally with `npm run dev` and use the URL printed by Vite.
- **GitHub repository:** [KimberlySantana/Final_Roomie](https://github.com/KimberlySantana/Final_Roomie).
- **Supabase project:** Roomie Staging, `rgyfypwxkdsybhppliiz`, at `https://rgyfypwxkdsybhppliiz.supabase.co`.
- **Working copy:** `Final_Roomie`.

### Main files and folders

- `src/` — React application, household data access, planning review, and email approval UI.
- `supabase/migrations/` — versioned household, planning, availability validation, and email schema.
- `supabase/functions/generate-chore-plan/` — scheduler, validation, and bundled Skill.
- `supabase/functions/send-roomie-email/` — server-side email approval and delivery.
- `agent/skills/weekly-roommate-chore-scheduling/SKILL.md` — canonical scheduling Skill.
- `scripts/sync-roomie-skill.mjs` — synchronizes the Skill bundle.
- `supabase/history/` and `scripts/stage-scheduler-migration-replay.mjs` — recorded planning SQL and isolated replay helper.
- `docs/hybrid-scheduler-deployment.md` — migration history, deployment, and acceptance guidance.
- `docs/database-design.md` and `docs/agent-foundation.md` — database and agent design.
- `.env.example` — public URL and placeholder for the publishable key. Keep real local values in ignored `.env.local`.

## 3. How the agent works

### Intended task

The agent should turn a household's chores, roommate availability, chore preferences, and previous assignment/completion history into a fair weekly schedule. It should balance effort, avoid unavailable times, explain assignments, identify conflicts, and identify unassigned chores.

### Skill

The Skill is `weekly-roommate-chore-scheduling`, created with the BUS4498 Skill Builder and stored at `agent/skills/weekly-roommate-chore-scheduling/SKILL.md`. It requires a weekly schedule marked **DRAFT FOR REVIEW**, assignment and due-date details, reasoning, workload totals, conflicts, and unassigned chores. It says to ask for missing essential information, never invent facts, never finalize without human approval, and never take external actions without explicit human approval.

The scheduler checks complete candidate schedules before the model selects and explains one. The canonical file is synchronized into the server bundle with:

```bash
npm run skill:sync
```

The server-side function loads the bundled Skill and calculates a SHA-256 hash. The hash and Skill name are recorded in `agent_runs` and `plans`. The browser cannot provide replacement `skill` or `instructions` fields; the function rejects those fields.

### External tools and services

- **Supabase Auth/Data API:** email/password identity, profiles, households, membership, RLS, and explicit Data API grants.
- **Supabase Edge Functions:** the deployed planner and email functions enforce server-side authorization.
- **OpenAI Responses API:** evaluates scheduling tradeoffs. The provider key must be a Supabase Secret, never a frontend variable or GitHub file.
- **BUS4498 Skill Builder:** source of the versioned scheduling Skill.
- **Resend:** email delivery uses the `send-roomie-email` Supabase Edge Function with server-side approval and duplicate-send controls.

### Memory

Memory across sessions is a design requirement, not a completed feature. `docs/database-design.md` proposes an `agent_memories` table with explicit household/private scope, owner, source, retention, and deletion/archive behavior. Previous assignments in `chore_assignments` provide planning history and fairness context.

### Human checkpoints

The safety flow is:

1. The server generates a `draft` plan.
2. Roommates review and edit it.
3. An authorized member approves or rejects it.
4. Only explicitly approved content may be sent through external services.

The deployed `review_plan` RPC allows an active household owner or admin to approve or reject a draft. The availability migration checks the plan again at approval. Email approval and delivery use their separate implemented flow.

### Key decisions and reasons

- Use the household as the privacy boundary; every household-owned row should carry `household_id` so RLS is auditable.
- Require active membership for household data access; do not use editable user metadata for authorization.
- Use a security-definer membership helper to avoid circular RLS checks on `household_members`.
- Add explicit grants as well as RLS because this Supabase project uses opt-in Data API exposure for new tables.
- Load Skill instructions on the server, not from browser input, so a client cannot change the agent's rules.
- Record the Skill hash per run so a draft can be traced to the exact instructions used.
- Keep AI and email credentials server-side.
- Keep generated plans as drafts until a human reviews them.
- Preserve the existing UI design while adding only the backend test controls needed so far.

## 4. Where things stand

### Confirmed

- All eleven repository migrations match the Roomie Staging ledger after normalizing whitespace and comments. The latest dry run has no pending migrations.
- The scheduler and Resend Edge Functions are active with JWT verification enabled.
- The team confirmed live schedule generation, human approval, and dashboard assignment display.
- Scheduler and email unit tests, the Edge Function type check, build, and lint passed during the latest review.
- The local historical planning migration was restored to the SQL recorded in staging. The isolated replay helper checks the migration manifest before staging a fresh local replay.

### Remaining work

- Release the matching frontend through the team's normal process. The existing Pages workflow uses the verified public publishable key.
- Test cross-household isolation with designated test accounts when authorized.
- Persistent agent memory remains proposed. Google Calendar OAuth and external event synchronization are not used.
- Resend delivery requires the approved recipient and sender configuration described in the README.

## 5. Next steps

1. Review the pending Git changes and keep local credentials and temporary files excluded.
2. Review the migration dry run against the confirmed staging project before any future deployment. Stop if unexpected migrations appear.
3. Run `npm run skill:sync`, `npm test`, `npm run build`, and `npm run lint` before releasing changes.
4. Verify the matching frontend, plan approval, built-in availability calendar, and Resend preview using authorized test accounts. Sending an email requires separate human approval.

## 6. Setup, accounts, and secret storage

Only secret names are listed here; no key or password belongs in this file.

| Service/account | Use | Secret names and storage |
| --- | --- | --- |
| GitHub personal/team account | Public source repository and collaboration | GitHub authentication is handled outside the repository by the user's Git credential manager, browser login, or GitHub CLI. The exact personal-account setup is **not confirmed**. No GitHub token belongs in the repo. |
| Roomie Staging Supabase | Auth, Postgres/Data API, RLS, migrations, and Edge Functions | Local values belong in ignored `.env.local`. The Pages workflow contains the verified public publishable key. Private credentials remain in Supabase Secrets. |
| Supabase Edge Functions | Server-side planning boundary | `OPENAI_API_KEY` and `OPENAI_MODEL` are intended to be stored in Supabase Edge Function Secrets. The names were confirmed present in staging. Values remain private. |
| OpenAI API | Model calls from the Edge Function | Uses the server-side `OPENAI_API_KEY`; never expose it in frontend code or GitHub. |
| Resend | Approved household email delivery | `RESEND_API_KEY` is stored in Supabase Edge Function Secrets and must never be exposed in frontend code or GitHub. |
| Supabase service role | Trusted server-only writes from the Edge Function for plans and agent-run audit records | The `SUPABASE_SERVICE_ROLE_KEY` must remain in Supabase's server environment and must never be used in frontend code. It is supplied by the server environment and must never be committed. |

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
