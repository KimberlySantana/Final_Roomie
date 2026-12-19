> Historical manual test log. These observations predate the latest scheduler and UI refinements. Use TESTING.md for current verification and remaining checks.

# Roomie Testing Log

## Test 1: AI Chore Planning and Approval

**Status:** PASSED

### Steps tested
1. Generated a new AI chore plan.
2. Reviewed the suggested chore assignments.
3. Edited the proposed schedule.
4. Saved the updated draft.
5. Verified that no potential conflict warnings remained.
6. Approved the chore plan through the human approval checkpoint.
7. Verified that the approved assignments appeared on the Chore Board.

### Final assignments
| Chore | Assigned to | Due date | Estimated effort |
|---|---|---|---|
| Take out trash (test) | Kimberly | December 17, 2026 | 10 minutes |
| Kitchen reset | Kimberly | December 17, 2026 | 20 minutes |

### Result
The AI chore-planning workflow completed successfully. The plan was approved, and both assignments appeared on the household Chore Board.

### Notes
The AI-generated weekday explanation for the trash chore did not match the calendar date. December 17, 2026 is a Thursday, not Saturday.

## Test 3: Household Availability

**Status:** PASSED

### Steps tested
1. Opened the Household Availability page.
2. Reviewed Kimberly's weekly availability.
3. Refreshed the browser page.
4. Verified that December 11 remained marked Unavailable.

### Result
Kimberly's weekly availability settings remained consistent after refreshing the page.

Verified schedule:
- Monday: Unavailable
- Tuesday: Unavailable
- Wednesday: Unavailable
- Thursday: Available
- Friday: Unavailable
- Saturday: Available
- Sunday: Unavailable

## Test 2: Chore Preferences

**Status:** PASSED

### Steps tested
1. Opened the Chore Preferences page.
2. Selected Preferred for Kitchen reset.
3. Saved the preferences.
4. Refreshed the browser page.
5. Verified that Preferred remained selected.

### Result
The Kitchen reset preference remained saved after refreshing the page, confirming that the preference persisted.

## Test 4: Chore Board

**Status:** PASSED

### Steps tested
1. Opened the Chore Board.
2. Reviewed all displayed chores.
3. Verified the older December 10 trash chore was marked Complete.
4. Verified the December 17 trash chore was marked Open.
5. Verified the December 17 Kitchen reset chore was marked Open.
6. Confirmed all three chores were assigned to Kimberly.

### Result
The Chore Board correctly displayed the older completed assignment and the two newly approved assignments.

## Test 5: Completing a Chore

**Status:** PASSED

### Steps tested
1. Opened the Chore Board.
2. Located the December 17 Take out trash (test) assignment.
3. Clicked Complete.
4. Verified that the chore's status changed to Complete.

### Result
Roomie successfully updated the chore assignment from Open to Complete.

## Edge Case Test 1: Assignment Outside Requested Date Range

**Status:** VALIDATION PASSED — AI GENERATION ISSUE IDENTIFIED

### Steps tested
1. Opened AI Plan Review.
2. Attempted to generate a new draft for December 11–17, 2026.
3. Roomie attempted to create an assignment due December 10.
4. The application rejected the draft because December 10 was outside the requested date range.
5. Verified that the previously approved plan remained intact.

### Result
Roomie's date-range validation correctly blocked an assignment outside the requested week. However, the AI planner still attempted to generate an invalid date. This issue requires further investigation.

### Safety observation
The previously approved plan remained approved and its assignments remained on the Chore Board.

## Edge Case Test 2: Roommate Availability

**Status:** PARTIALLY VERIFIED

### Steps tested
1. Reviewed Kimberly's weekly availability.
2. Confirmed Thursday and Saturday are marked Available.
3. Confirmed Monday, Tuesday, Wednesday, Friday, and Sunday are marked Unavailable.
4. Reviewed the approved chore plan.
5. Verified both December 17 assignments show Kimberly as available.

### Result
Both approved chores are scheduled on a day Kimberly is available. The application displays availability information correctly.

### Remaining work
A separate test is still needed to confirm that the AI planner rejects or avoids assigning chores on unavailable days.

## Edge Case Test 3: Empty Chore Preferences

**Status:** INPUT RESTRICTION VERIFIED

### Steps tested
1. Opened Chore Preferences.
2. Confirmed Kitchen reset was set to Preferred.
3. Changed Take out trash (test) from Preferred to Acceptable.
4. Saved the preference change.
5. Checked whether an empty or unspecified preference could be selected.

### Result
The application only offers three preference choices: Preferred, Acceptable, and Disliked. There is no empty or unspecified option.

### Observation
The application appears to require users to select one of the three available preferences for each chore.
