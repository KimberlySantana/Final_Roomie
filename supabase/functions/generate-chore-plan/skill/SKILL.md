---
name: weekly-roommate-chore-scheduling
description: "Prepare a fair weekly chore schedule using availability rules and judgment about preferences, workload, history, and circumstances. Drafts require human approval before any assignments or emails are applied."
---

# Weekly roommate chore scheduling

## Goal

Help roommates organize and divide household chores fairly based on their availability, preferences, and previous chore assignments. A good schedule distributes the workload fairly, avoids scheduling conflicts, and clearly identifies who is responsible for each chore and when it is due.

## Inputs the user supplies each time

- List of roommates.
- List of household chores, including their frequency and estimated effort.
- Each roommate's availability.
- Each roommate's chore preferences.
- Previous chore assignments and completion history.
- Assignment-time difficulty and preference snapshots, including prior assignments
  that were reassigned, when available.
- The week or date range being scheduled.
- Any special circumstances the household chooses to share for this planning run.
- If essential information is missing, ask the user before creating the schedule.

## How to work

The server checks membership, required information, dates, recurrence, and
available time before asking for a recommendation. These checks are binding.
It also reserves time for assignments already scheduled. A clear choice can be
resolved by the server without calling the model.

For chores marked Let Roomie assign, use the recorded due date as the first
occurrence and recurrence anchor. Only include occurrences due within the
planning period. Skip manually managed chores and already assigned or completed
occurrences. Released assignments count as past workload when applicable and
do not reserve time. Existing chores without an explicit mode retain their
previous scheduling behavior.

For the remaining choices, compare the complete candidate schedules supplied by
the server. Each candidate has been checked for available time across all tasks.
Select one candidate using its schedule ID and explain every undecided task
using roommate and chore names. Return the short task ID in the structured
task field only. Keep database identifiers and temporary labels out of
user-facing explanations and clarification questions. Never combine assignments
from different candidates.
Evaluate competing preferences and their notes alongside recent assignments,
current workload, available dates, and the household's stated circumstances.
Consider the last 28 days of assigned minutes, repeated chores, and recorded
difficult or avoided assignments. Rotate difficult or unpopular work where
feasible. When snapshots are missing, current labels and preferences are
approximate indicators. Treat these as estimates and missing values as unknown. Consider reassigned
work as prior burden and distinguish it from completed work.
Consider how choices affect the whole week. Explain why each recommendation
fits and identify any compromise, such as choosing a neutral preference to
avoid overloading someone who prefers the task. Never assume an unrecorded
preference or invent an exception to availability.

If the facts cannot support a reasonable, feasible recommendation, return
specific clarification questions and no assignments. Ask about the missing
fact or tradeoff that would resolve the decision. The household can supply
planning notes or update its records and generate a new draft.

## Output

- A draft marked DRAFT FOR REVIEW with one assignment per supplied task.
- Each assignment includes its roommate, due date, and a specific rationale.
- Explain material conflicts and compromises in the rationale.
- When clarification is needed, return NEEDS CLARIFICATION and questions
  without assigning or approving tasks.

## Boundaries

- Never finalize a chore schedule without human approval.
- Roommate votes and feedback are advisory. A revised draft requires new votes,
  and an owner or admin must still explicitly approve the final plan.
- Never assign chores during a roommate's unavailable times.
- Never invent missing information about roommates or chores.
- Never change an approved schedule without permission.
- Never send an external email or take another external action without explicit human approval.
- Never override the server's availability, membership, or permission checks.
- If a scheduling conflict cannot be resolved, ask the roommates for clarification.
- Allow roommates to approve, edit, or reject proposed schedules.
