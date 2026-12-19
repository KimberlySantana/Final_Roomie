import test from 'node:test'
import assert from 'node:assert/strict'
import { accountabilityAssignments, accountabilityStart, choreState, completionLabel, completionRates } from './accountability.js'
import { getChoreSets } from './mockData.js'

test('chore states separate upcoming, completed, overdue and unassigned', () => {
  const base = { assignedTo: 'a', dueDate: '2026-12-18' }
  assert.equal(choreState(base, '2026-12-18'), 'upcoming')
  assert.equal(choreState({ ...base, dueDate: '2026-12-17' }, '2026-12-18'), 'overdue')
  assert.equal(choreState({ ...base, completed: true }, '2026-12-18'), 'completed')
  assert.equal(choreState({ ...base, assignedTo: '' }, '2026-12-18'), 'unassigned')
  const sets = getChoreSets([base, { ...base, completed: true }, { ...base, dueDate: '2026-12-17' }], '2026-12-18')
  assert.deepEqual([sets.upcoming.length, sets.completed.length, sets.overdue.length], [1, 1, 1])
})

test('completion rates use the 28-day due window and exclude skipped and unassigned work', () => {
  const row = { assignedTo: 'a', dueDate: '2026-12-18' }
  const rates = completionRates([{ id: 'a' }, { id: 'b' }], [
    { ...row, completed: true }, row, { ...row, status: 'skipped' }, { ...row, assignedTo: '' },
    { ...row, dueDate: '2026-12-19' }, { ...row, dueDate: '2026-11-20' },
  ], '2026-12-18')
  assert.equal(accountabilityStart('2026-12-18'), '2026-11-21')
  assert.deepEqual([rates[0].due, rates[0].completed, rates[0].rate], [2, 1, 50])
  assert.equal(rates[1].rate, null)
  assert.equal(completionLabel(null), 'Completion time unavailable')
})

test('removed completed assignments retain their contribution without counting reopened work', () => {
  const rows = [{ id: 'current', assignee_id: 'a', due_date: '2026-12-18', status: 'assigned' }]
  const events = [
    { assignment_id: 'reopened', event_type: 'reopened', assignee_id: 'a', due_date: '2026-12-17' },
    { assignment_id: 'reopened', event_type: 'completed', assignee_id: 'a', due_date: '2026-12-17' },
    { assignment_id: 'removed', event_type: 'completed', assignee_id: 'a', due_date: '2026-12-16' },
    { assignment_id: 'current', event_type: 'completed', assignee_id: 'a', due_date: '2026-12-18' },
  ]
  const rates = completionRates([{ id: 'a' }], accountabilityAssignments(rows, events), '2026-12-18')
  assert.deepEqual([rates[0].due, rates[0].completed, rates[0].rate], [2, 1, 50])
})
