import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFairnessHistory } from './fairness.js'

const members = [{ id: 'a' }, { id: 'b' }]
const chores = [{ id: 'k', name: 'Kitchen' }]
const row = { id: 'one', chore_id: 'k', assignee_id: 'a', due_date: '2026-12-10',
  effort_minutes: 30, status: 'completed', difficulty_at_assignment: 'hard', preference_at_assignment: 'avoid' }

test('history counts assigned and completed minutes, difficulty and prior assignees', () => {
  const history = buildFairnessHistory(members, [row, { ...row, id: 'two', assignee_id: 'b', status: 'assigned' }],
    [{ ...row, id: 'three', previous_assignee_id: 'b', previous_status: 'assigned' }], chores, '2026-11-21', '2026-12-18')
  assert.deepEqual([history.a.assigned, history.a.completed, history.a.minutes, history.a.completedMinutes, history.a.hard, history.a.avoided], [1, 1, 30, 30, 1, 1])
  assert.deepEqual([history.b.assigned, history.b.completed, history.b.minutes], [2, 0, 60])
  assert.equal(history.b.entries.find((entry) => entry.id === 'three').reassigned, true)
  assert.equal(history.a.entries[0].title, 'Kitchen')
})

test('history ignores out-of-range, skipped and non-member rows and retains unknown snapshots', () => {
  const history = buildFairnessHistory(members, [
    { ...row, id: 'old', due_date: '2026-11-20' }, { ...row, id: 'future', due_date: '2026-12-19' },
    { ...row, id: 'skip', status: 'skipped' }, { ...row, id: 'outside', assignee_id: 'other' },
    { ...row, id: 'legacy', difficulty_at_assignment: null, preference_at_assignment: null },
  ], [], chores, '2026-11-21', '2026-12-18')
  assert.equal(history.a.assigned, 1)
  assert.equal(history.a.hard, 0)
  assert.equal(history.a.avoided, 0)
  assert.equal(history.a.entries[0].difficulty, null)
  assert.equal(history.b.assigned, 0)
})

test('legacy assignments use clearly marked current labels without rewriting history', () => {
  const legacy = { ...row, difficulty_at_assignment: null, preference_at_assignment: null }
  const history = buildFairnessHistory(members, [legacy], [], [{ ...chores[0], difficulty: 'hard' }],
    '2026-11-21', '2026-12-18', [{ user_id: 'a', chore_id: 'k', preference: 'avoid' }])
  assert.equal(history.a.hard, 1)
  assert.equal(history.a.avoided, 1)
  assert.equal(history.a.entries[0].estimatedDifficulty, true)
  assert.equal(history.a.entries[0].estimatedPreference, true)
  assert.equal(legacy.difficulty_at_assignment, null)
})
