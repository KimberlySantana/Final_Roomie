import test from 'node:test'
import assert from 'node:assert/strict'
import { chorePresets, presetForm, starterChoreRows, validEffort } from './chorePresets.js'
import { addDays } from './liveData.js'

test('starter choices are optional, deduplicated and remain unassigned', () => {
  assert.deepEqual(starterChoreRows([], 'h', 'u', '2026-12-21', addDays), [])
  const rows = starterChoreRows(['kitchen', 'bathroom', 'kitchen', 'unknown'], 'h', 'u', '2026-12-21', addDays)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((row) => row.ai_due_date), ['2026-12-21', '2026-12-23'])
  assert.ok(rows.every((row) => row.household_id === 'h' && row.created_by === 'u' &&
    row.assignment_mode === 'ai' && row.ai_pending && !('assignee_id' in row)))
  assert.ok(chorePresets.every((preset) => validEffort(presetForm(preset).estimatedEffort)))
})

test('effort accepts useful formats and rejects missing or invalid durations', () => {
  for (const value of ['15', '15 min', '1h 30m', '1.5 hours', '1440 minutes']) assert.equal(validEffort(value), true, value)
  for (const value of ['', '0 min', 'wrong', '-5 min', '1441 min', '2h nonsense']) assert.equal(validEffort(value), false, value)
})
