# Roomie database design

Status: household, planning, availability validation, and email approval are implemented in `supabase/migrations/` and applied to Roomie Staging. Agent memory remains a proposal.

Project: Roomie Staging
Project ref: `rgyfypwxkdsybhppliiz`

## Implemented first slice

The first migrations create `profiles`, `households`, and `household_members`, enable RLS on all three, and add a `create_household` RPC. The RPC lets a signed-in user create a household and become its owner in one operation. The `join_household` RPC supports invitation codes.

## Privacy model

Roomie should treat a household as the privacy boundary. A signed-in user can see data only when they are an active member of that household. Every household-owned table should carry a `household_id` so the access rule is easy to audit.

Supabase Auth owns identity records in `auth.users`. The application should keep profile and membership data in its own tables rather than trusting editable user metadata for authorization.

## Tables and planned extensions

### Identity and households

- `profiles`: one row per signed-in user; display name, timezone, and onboarding preferences.
- `households`: the shared home; name, creator, and created timestamp.
- `household_members`: joins users to households; role (`owner`, `admin`, or `member`), invite status, and joined timestamp. A user/household pair should be unique.

### Chore planning

- `chores`: reusable chore definitions owned by a household; title, description, estimated effort, frequency, and active flag.
- `availability`: a member's recurring weekly available windows and timezone.
- `chore_preferences`: a member's preference or avoidance for a chore, with an optional reason and weight.
- `chore_assignments`: completed and historical assignments, including assignee, chore, due date, completion status, and effort estimate. This is the history used for fairness calculations.
- `plans`: one generated plan for a time window. It stores lifecycle status: `draft`, `pending_review`, `approved`, `rejected`, or `archived`.
- `plan_assignments`: the proposed assignments inside a plan, including the rationale shown to roommates and the final approved values.
- The deployed voting migration adds `plan_votes`, keyed by plan,
  revision and voter, and `chore_assignment_reassignments` for prior assignees.
  Active household members can read their household's current votes and
  reassignment history. Votes are written through a membership-checked RPC.
- New chore assignments capture difficulty and preference snapshots. Legacy
  snapshots remain unknown in the database.

### Agent, memory, and email delivery

- `agent_runs`: an audit record for each server-side planning run: household, plan, status, model/skill version, timestamps, and safe summaries. Do not store API keys or raw provider credentials.
- `agent_memories`: explicit, user-visible memory items. Each row should have a scope (`household` or `private`), an owner/member when private, a source, a retention rule, and a delete/archive path.
- `email_deliveries`: household-scoped email delivery attempts and statuses, used to prevent duplicate delivery and support safe retries.
- `email_approval_proposals`: the exact recipients, subject, and message awaiting explicit approval from an authorized household admin.

## Row Level Security plan

Enable RLS on every application table in an exposed schema. The intended policy shape is:

| Data | Who can read it? | Who can write it? |
| --- | --- | --- |
| Profiles | The user; limited household display fields for active housemates | The user for their own profile |
| Households and members | Active members; membership details limited to the household | Owner/admin for membership changes; users can accept or leave according to the invite flow |
| Chores, availability, preferences | Active members of the same household; former members' personal inputs are hidden | Members for their own preferences/availability; owners/admins for shared chore definitions |
| Assignments and plans | Active members of the same household; historical assignments remain for fairness | Server-side plan creation and metadata; the plan creator or an active owner/admin may edit draft/pending-review assignments; owner/admin approval only |
| Agent runs and household memory | Active household members for household-scoped items; owner only for private items | Server-side agent or an authorized member action |
| Email delivery and approval records | Authorized household admins | Server-side delivery flow after human approval |

Every `UPDATE` policy needs both a `USING` condition and a matching `WITH CHECK` condition so a user cannot move a row into another household. Membership checks must verify the current authenticated user and active membership; a generic `authenticated` role check by itself is not enough.

## Data API grants

This Supabase project uses opt-in exposure for new Data API objects. RLS alone is not enough: table grants decide whether a role can reach a table at all, while RLS decides which rows it can see.

The foundation migration explicitly grants the signed-in `authenticated` role the minimum access it needs: reads for planning tables, personal input writes, admin-managed chore writes, and draft/pending-review assignment edits. It does not grant authenticated users direct writes to `plans` or `agent_runs`; those records are written by the trusted server workflow so Skill hashes, model provenance, and execution statuses cannot be forged. It does not add anonymous access or expose secret credentials to the browser. The server-only `service_role` grants must never be used in frontend code.

Profile table access is column-limited for signed-in users to the fields needed by the app: `id`, `display_name`, and `timezone`. Internal timestamps are not exposed through the authenticated Data API.

When future tables are added, each migration should explicitly grant only the needed operations, enable RLS, and add policies in the same migration. Verify both layers after every schema change.

## Review checkpoint

The safety boundary should be explicit:

1. The server-side agent creates a `draft` plan.
2. Roommates review and edit the draft.
3. A member with the required household permission approves or rejects it.
4. Any proposed email is previewed and explicitly approved by an authorized household admin.
5. The server sends only the approved content and records the delivery result to prevent duplicate sends.

The browser should never call an email provider with a service credential, and the AI agent should not bypass the review state to send email. The built-in Availability Calendar is household data and remains separate from external integrations.

## Future integration boundaries

- **Supabase Auth/Data API:** authentication and household-scoped data access.
- **Server-side AI agent:** receives a minimal, authorized household snapshot and returns a proposed plan plus explanations.
- **BUS4498 Skill Builder:** store the skill name/version and the input/output contract in `agent_runs`; do not treat the skill's text as an authorization mechanism.
- **Memory:** read only the memory scope authorized for the current household/user, with user-visible deletion controls.
- **Resend:** email delivery occurs through a Supabase Edge Function after server-verifiable human approval.
