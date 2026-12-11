# Roomie database proposal

Status: the identity/household foundation is implemented in `supabase/migrations/`; the remaining planning tables and integrations are still proposals.

Project: `roomie-chore-planner`
Project ref: `qxrxoqxlzmqcbladauqu`

## Implemented first slice

The first migrations create `profiles`, `households`, and `household_members`, enable RLS on all three, and add a `create_household` RPC. The RPC lets a signed-in user create a household and become its owner in one operation. Roommate invitations are intentionally deferred.

## Privacy model

Roomie should treat a household as the privacy boundary. A signed-in user can see data only when they are an active member of that household. Every household-owned table should carry a `household_id` so the access rule is easy to audit.

Supabase Auth owns identity records in `auth.users`. The application should keep profile and membership data in its own tables rather than trusting editable user metadata for authorization.

## Proposed tables

### Identity and households

- `profiles`: one row per signed-in user; display name, timezone, and onboarding preferences.
- `households`: the shared home; name, creator, and created timestamp.
- `household_members`: joins users to households; role (`owner`, `admin`, or `member`), invite status, and joined timestamp. A user/household pair should be unique.

### Chore planning

- `chores`: reusable chore definitions owned by a household; title, description, estimated effort, frequency, and active flag.
- `availability`: a member's recurring or date-specific available windows and timezone.
- `chore_preferences`: a member's preference or avoidance for a chore, with an optional reason and weight.
- `assignments`: completed and historical assignments, including assignee, chore, due date, completion status, and effort estimate. This is the history used for fairness calculations.
- `plans`: one generated plan for a time window. It stores lifecycle status: `draft`, `pending_review`, `approved`, `rejected`, or `archived`.
- `plan_assignments`: the proposed assignments inside a plan, including the rationale shown to roommates and the final approved values.

### Agent, memory, and integrations

- `agent_runs`: an audit record for each server-side planning run: household, plan, status, model/skill version, timestamps, and safe summaries. Do not store API keys or raw provider credentials.
- `agent_memories`: explicit, user-visible memory items. Each row should have a scope (`household` or `private`), an owner/member when private, a source, a retention rule, and a delete/archive path.
- `calendar_connections`: provider and external-calendar metadata for a user. OAuth refresh tokens should live in a server-side secret store or encrypted server-side storage, not in browser-accessible rows.
- `calendar_events`: the mapping from an approved plan assignment to an external event, with provider ID, sync status, and error details.

## Row Level Security plan

Enable RLS on every application table in an exposed schema. The intended policy shape is:

| Data | Who can read it? | Who can write it? |
| --- | --- | --- |
| Profiles | The user; limited household display fields for active housemates | The user for their own profile |
| Households and members | Active members; membership details limited to the household | Owner/admin for membership changes; users can accept or leave according to the invite flow |
| Chores, availability, preferences | Active members of the same household; former members' personal inputs are hidden | Members for their own preferences/availability; owners/admins for shared chore definitions |
| Assignments and plans | Active members of the same household; historical assignments remain for fairness | Server-side plan creation and metadata; the plan creator or an active owner/admin may edit draft/pending-review assignments; owner/admin approval only |
| Agent runs and household memory | Active household members for household-scoped items; owner only for private items | Server-side agent or an authorized member action |
| Calendar connection metadata | The connection owner only | The connection owner through the server-side OAuth flow |
| Calendar events | The member/household scope allowed by the plan | Server-side sync only after plan approval |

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
4. Only an `approved` plan can enter the calendar-sync workflow.
5. Calendar events are created idempotently and recorded in `calendar_events`.

The browser should never call a calendar provider with a service credential, and the AI agent should not bypass the review state to create events.

## Future integration boundaries

- **Supabase Auth/Data API:** authentication and household-scoped data access.
- **Server-side AI agent:** receives a minimal, authorized household snapshot and returns a proposed plan plus explanations.
- **BUS4498 Skill Builder:** store the skill name/version and the input/output contract in `agent_runs`; do not treat the skill's text as an authorization mechanism.
- **Memory:** read only the memory scope authorized for the current household/user, with user-visible deletion controls.
- **Calendar provider:** OAuth and event writes occur server-side after approval.
