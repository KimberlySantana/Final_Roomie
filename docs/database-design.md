# Roomie database proposal

Status: proposal only. This document does not create tables or change the Supabase project.

Project: `roomie-chore-planner`
Project ref: `qxrxoqxlzmqcbladauqu`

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
| Chores, availability, preferences | Active members of the same household | Members for their own preferences/availability; admins for shared chore definitions |
| Assignments and plans | Active members of the same household | The server-side planning workflow and explicit member edits, with ownership checks |
| Agent runs and household memory | Active household members for household-scoped items; owner only for private items | Server-side agent or an authorized member action |
| Calendar connection metadata | The connection owner only | The connection owner through the server-side OAuth flow |
| Calendar events | The member/household scope allowed by the plan | Server-side sync only after plan approval |

Every `UPDATE` policy needs both a `USING` condition and a matching `WITH CHECK` condition so a user cannot move a row into another household. Membership checks must verify the current authenticated user and active membership; a generic `authenticated` role check by itself is not enough.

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
