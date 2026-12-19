# Roomie server-side chore-planning foundation

Status: the planning and availability migrations and scheduler Edge Function are deployed to Roomie Staging. The team confirmed live generation, approval, and dashboard assignment display.

## Skill loading

The canonical instructions are in `agent/skills/weekly-roommate-chore-scheduling/SKILL.md`.

The Edge Function bundle contains a synchronized copy at `supabase/functions/generate-chore-plan/skill/SKILL.md`. `loadSkill()` reads that file or falls back to the synchronized TypeScript copy. It computes a SHA-256 hash stored in `agent_runs.skill_hash` and `plans.skill_hash` so a draft can be traced to the exact Skill content used.

The browser request cannot provide `skill` or `instructions`; the function rejects those fields and never treats browser text as agent instructions.

Use `npm run skill:sync` after changing the canonical Skill and before local serving or deployment.

## Required planning data

The planning migration adds household-scoped tables for:

- `chores`: name, description, frequency, estimated effort, and active state.
- `availability`: each roommate's weekday/time windows and timezone.
- `chore_preferences`: each roommate's preference, weight, and notes for a chore.
- `chore_assignments`: previous assignments and completion history.
- `plans`: date range, Skill hash, model, and lifecycle status. Plans are created and updated only by the trusted server workflow; clients can read them but cannot forge Skill hashes, model provenance, or status values.
- `plan_assignments`: draft assignments with due dates, effort, and rationale.
- `agent_runs`: request status, missing-input list, Skill hash, model, and safe input counts. These audit rows are server-write-only.

Household owners and admins manage shared chore definitions. Active members can manage their own availability and preferences. Only the plan creator or an active household owner/admin can insert, edit, or delete assignments while a plan is `draft` or `pending_review`; once a plan is approved or rejected, those assignment rows are locked by RLS. Deleting a plan is restricted while assignments or audit records still reference it.

When a member leaves, their availability and preferences remain stored for audit purposes but are hidden from the household and excluded from the server-side planning snapshot. Historical chore assignments remain visible to active household members so fairness calculations can account for past work.

The Edge Function uses the caller-scoped Supabase client for authorized reads and a separate server-only Supabase client for `agent_runs`, `plans`, and generated `plan_assignments` writes. The service-role credential must remain in Supabase's server environment and must never be sent to the browser.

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

The model receives only data authorized for the active household. It selects a complete server-validated candidate schedule and explains each undecided task, or requests clarification. The function validates the selection before writing draft `plans` and `plan_assignments`.

The migration includes a `review_plan` RPC. Only an active household owner or admin can approve or reject a draft/pending-review plan; direct client updates to plan metadata and status are not granted. There is still no calendar provider, reminder sender, or calendar-event write in this foundation.

The deployed [weekly voting and fairness backend update](weekly-voting-fairness.md)
adds advisory votes and revision-aware review, and includes recent difficulty,
avoidance and reassignment history in scheduler decisions. The weekly voting
migration and scheduler are deployed. The matching frontend is included in this
repository.
