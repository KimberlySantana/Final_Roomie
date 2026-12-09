# Roomie server-side chore-planning foundation

Status: local foundation only. The planning migration and Edge Function have not been deployed or applied to the hosted project.

## Skill loading

The canonical instructions are in `agent/skills/weekly-roommate-chore-scheduling/SKILL.md`.

The Edge Function bundle contains a synchronized copy at `supabase/functions/generate-chore-plan/skill/SKILL.md`. `loadSkill()` reads that file during every generation request and computes a SHA-256 hash. The hash is stored in both `agent_runs.skill_hash` and `plans.skill_hash` so a draft can be traced to the exact Skill content used.

The browser request cannot provide `skill` or `instructions`; the function rejects those fields and never treats browser text as agent instructions.

Use `npm run skill:sync` after changing the canonical Skill and before local serving or deployment.

## Required planning data

The existing database only has identity and household membership. The planning migration adds empty tables for:

- `chores`: name, description, frequency, estimated effort, and active state.
- `availability`: each roommate's weekday/time windows and timezone.
- `chore_preferences`: each roommate's preference, weight, and notes for a chore.
- `chore_assignments`: previous assignments and completion history.
- `plans`: date range, Skill hash, model, and lifecycle status. Client-created plans can remain only `draft` or `pending_review`.
- `plan_assignments`: draft assignments with due dates, effort, and rationale.
- `agent_runs`: request status, missing-input list, Skill hash, model, and safe input counts.

The function does not invent missing inputs. It returns `needs_input` when there are no chores, a roommate lacks availability or preferences, or the household has no assignment history and the caller has not explicitly confirmed that the history is empty. It also requires a household ID and date range in the request.

## Request and output contract

```json
{
  "household_id": "...",
  "week_start": "YYYY-MM-DD",
  "week_end": "YYYY-MM-DD",
  "history_confirmed_empty": false
}
```

The model receives only data authorized for the active household. Its structured output must be marked `DRAFT FOR REVIEW`, reference known chore/member IDs, and include assignments, rationales, workload totals, conflicts, and unassigned chores. The function validates those references and dates before writing `plans` and `plan_assignments`.

There is no calendar provider, reminder sender, approval endpoint, or approved-plan write in this foundation.
