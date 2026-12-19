import test from 'node:test'
import assert from 'node:assert/strict'
import { candidateProposals, dailyCapacities, finishSchedule, prepareSchedule, validDate } from './scheduling.js'

const members = [{ user_id: 'a' }, { user_id: 'b' }]
const chore = { id: 'kitchen', name: 'Kitchen', frequency: 'weekly', estimated_minutes: 30 }
const availability = members.flatMap(({ user_id }) => Array.from({ length: 7 }, (_, weekday) => ({
  user_id, weekday, start_time: '09:00:00', end_time: '10:00:00', timezone: 'UTC',
})))
const preferences = members.map(({ user_id }) => ({ user_id, chore_id: chore.id, preference: 'prefer', notes: null }))
const fixture = (overrides = {}) => ({
  members, chores: [chore], availability, preferences, history: [],
  weekStart: '2026-12-21', weekEnd: '2026-12-27', historyConfirmedEmpty: true, ...overrides,
})

test('competing preferences go to the model with feasible options and a rationale', () => {
  const prepared = prepareSchedule(fixture())
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.fixed.length, 0)
  assert.equal(prepared.choices.length, 1)
  const task = prepared.choices[0]
  assert.ok(task.options.some((option) => option.user_id === 'a'))
  assert.ok(task.options.some((option) => option.user_id === 'b'))
  const result = finishSchedule(prepared, [{
    task_id: task.task_id, assignee_id: 'b', due_date: '2026-12-21',
    rationale: 'Both prefer this chore. B has had fewer recent assignments.',
  }])
  assert.equal(result[0].assignee_id, 'b')
  assert.match(result[0].rationale, /Both prefer/)
})

test('a preferred chore with unequal recent workload remains a tradeoff for the model', () => {
  const prepared = prepareSchedule(fixture({
    preferences: [preferences[0], { ...preferences[1], preference: 'neutral' }],
    history: [{ chore_id: 'other', assignee_id: 'a', due_date: '2026-12-18', status: 'completed', effort_minutes: 180 }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 1)
  assert.equal(prepared.workload.find((item) => item.user_id === 'a').recent_minutes, 180)
})

test('insufficient availability asks for input without calling the model', () => {
  const prepared = prepareSchedule(fixture({ availability: availability.filter((row) => row.weekday === 2),
    weekEnd: '2026-12-21' }))
  assert.equal(prepared.kind, 'needs_input')
  assert.match(prepared.missing.join(' '), /available time/)
  const missing = prepareSchedule(fixture({ availability: availability.filter((row) => row.user_id === 'a') }))
  assert.equal(missing.kind, 'needs_input')
  assert.match(missing.missing.join(' '), /availability/)
})

test('a clear preference with equal workload is resolved without AI', () => {
  const prepared = prepareSchedule(fixture({ preferences: [preferences[0], { ...preferences[1], preference: 'neutral' }] }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 0)
  assert.equal(finishSchedule(prepared, [])[0].assignee_id, 'a')
})

test('equal preferences can be resolved by a clearly lighter workload', () => {
  const prepared = prepareSchedule(fixture({
    history: [{ chore_id: 'other', assignee_id: 'a', due_date: '2026-12-18', status: 'completed', effort_minutes: 90 }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 0)
  assert.equal(finishSchedule(prepared, [])[0].assignee_id, 'b')
})

test('difficult chores rotate away from recent difficult assignments', () => {
  const prepared = prepareSchedule(fixture({
    chores: [{ ...chore, difficulty: 'hard' }],
    history: [
      { chore_id: 'other-a', assignee_id: 'a', due_date: '2026-12-18', status: 'completed', effort_minutes: 30, difficulty_at_assignment: 'hard' },
      { chore_id: 'other-b', assignee_id: 'b', due_date: '2026-12-18', status: 'completed', effort_minutes: 30, difficulty_at_assignment: 'easy' },
    ],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(finishSchedule(prepared, [])[0].assignee_id, 'b')
  assert.equal(prepared.workload.find((item) => item.user_id === 'a').recent_hard_count, 1)
})

test('reassigned unpopular work still counts toward the previous roommate’s burden', () => {
  const prepared = prepareSchedule(fixture({
    reassignments: [{ chore_id: 'other', previous_assignee_id: 'a', due_date: '2026-12-17',
      previous_status: 'assigned', effort_minutes: 30, difficulty_at_assignment: 'hard', preference_at_assignment: 'avoid' }],
    chores: [{ ...chore, difficulty: 'hard' }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(finishSchedule(prepared, [])[0].assignee_id, 'b')
  assert.equal(prepared.workload.find((item) => item.user_id === 'a').recent_avoided_count, 1)
})

test('legacy workload uses current labels as estimates when snapshots are missing', () => {
  const prepared = prepareSchedule(fixture({
    chores: [{ ...chore, difficulty: 'hard' }],
    historyChores: [chore, { id: 'old', difficulty: 'hard' }],
    history: [{ chore_id: 'old', assignee_id: 'a', due_date: '2026-12-18', status: 'completed', effort_minutes: 30 }],
  }))
  assert.equal(prepared.workload.find((item) => item.user_id === 'a').inferred_hard_count, 1)
  assert.equal(finishSchedule(prepared, [])[0].assignee_id, 'b')
})

test('recent avoided work influences otherwise equal assignments', () => {
  const prepared = prepareSchedule(fixture({
    history: [
      { chore_id: 'other-a', assignee_id: 'a', due_date: '2026-12-18', status: 'completed', effort_minutes: 30, preference_at_assignment: 'avoid' },
      { chore_id: 'other-b', assignee_id: 'b', due_date: '2026-12-18', status: 'completed', effort_minutes: 30, preference_at_assignment: 'neutral' },
    ],
  }))
  assert.equal(finishSchedule(prepared, [])[0].assignee_id, 'b')
})

test('a repeated chore and a competing preference remain a decision for the model', () => {
  const prepared = prepareSchedule(fixture({
    preferences: [preferences[0], { ...preferences[1], preference: 'neutral' }],
    history: [{ chore_id: chore.id, assignee_id: 'a', due_date: '2026-12-14', status: 'completed', effort_minutes: 30 }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 1)
})

test('special circumstances and avoidance require judgment', () => {
  assert.equal(prepareSchedule(fixture({ notes: 'A has exams this week.' })).choices.length, 1)
  const single = prepareSchedule(fixture({
    members: [members[0]], preferences: [{ ...preferences[0], preference: 'avoid' }],
  }))
  assert.equal(single.choices.length, 1)
})

test('model choices cannot use unavailable dates or exceed daily capacity', () => {
  const prepared = prepareSchedule(fixture({ chores: [chore, { ...chore, id: 'bath' }], notes: 'Consider trades.' }))
  assert.equal(prepared.kind, 'ready')
  const proposals = prepared.choices.map((task) => ({
    task_id: task.task_id, assignee_id: 'a', due_date: '2026-12-21', rationale: 'A can do this.',
  }))
  assert.equal(finishSchedule(prepared, proposals).length, 2)
  assert.throws(() => finishSchedule(prepared, proposals.map((p) => ({ ...p, due_date: '2026-12-28' }))))
  const crowded = prepareSchedule(fixture({ chores: [chore, { ...chore, id: 'bath', estimated_minutes: 45 }], notes: 'Consider trades.' }))
  assert.throws(() => finishSchedule(crowded, crowded.choices.map((task) => ({
    task_id: task.task_id, assignee_id: 'a', due_date: '2026-12-21', rationale: 'A can do this.',
  }))), /available time/)
})

test('existing work uses capacity and daily chores do not duplicate scheduled dates', () => {
  const prepared = prepareSchedule(fixture({
    chores: [{ ...chore, frequency: 'daily' }],
    history: [{ chore_id: chore.id, assignee_id: 'a', due_date: '2026-12-21', status: 'assigned', effort_minutes: 30 }],
    notes: 'Review workload.',
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 6)
  assert.ok(prepared.choices.every((task) => !task.dates.includes('2026-12-21')))
})

test('weekly occurrences remain distinct across a longer requested range', () => {
  const prepared = prepareSchedule(fixture({ weekEnd: '2027-01-03', notes: 'Review the full period.' }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 2)
  assert.notEqual(prepared.choices[0].task_id, prepared.choices[1].task_id)
  assert.equal(prepared.choices[0].dates.length, 7)
  assert.equal(prepared.choices[1].dates.length, 7)
})

test('recurring chores request an anchor when missing and honor supplied dates', () => {
  const input = fixture({ chores: [{ ...chore, frequency: 'biweekly' }] })
  const missing = prepareSchedule(input)
  assert.equal(missing.kind, 'needs_input')
  assert.equal(missing.fields[0].chore_id, chore.id)
  const ready = prepareSchedule({ ...input, anchors: { kitchen: '2026-12-23' } })
  assert.equal(ready.kind, 'ready')
  assert.deepEqual(ready.choices[0].dates, ['2026-12-23'])
})

test('overlapping windows are merged without double counting and dates are strict', () => {
  const capacities = dailyCapacities([members[0]], [
    { user_id: 'a', weekday: 1, start_time: '09:00', end_time: '10:00' },
    { user_id: 'a', weekday: 1, start_time: '09:30', end_time: '10:30' },
  ], ['2026-12-21'])
  assert.equal(capacities.get('a:2026-12-21'), 90)
  assert.equal(validDate('2026-02-30'), false)
})

test('whole-schedule candidates prevent individually valid choices from overbooking a roommate', () => {
  const prepared = prepareSchedule(fixture({
    chores: [chore, { ...chore, id: 'bath', estimated_minutes: 45 }],
    availability: availability.filter((row) => row.weekday === 1),
    notes: 'Compare the tradeoffs.',
  }))
  assert.equal(prepared.kind, 'ready')
  assert.ok(prepared.candidates.length > 0)
  const invalid = prepared.choices.map((task) => ({
    task_id: task.task_id, assignee_id: 'a', due_date: '2026-12-21', rationale: 'A prefers it.',
  }))
  assert.throws(() => finishSchedule(prepared, invalid), /available time/)
  for (const [index] of prepared.candidates.entries()) {
    const reasons = prepared.choices.map((_, i) => ({ task_id: `T${i + 1}`, rationale: 'Balances the available time.' }))
    const proposals = candidateProposals(prepared, `S${index + 1}`, reasons)
    assert.equal(finishSchedule(prepared, proposals).length, 2)
  }
  assert.throws(() => candidateProposals(prepared, 'S999', []), /unknown_candidate/)
  assert.throws(() => candidateProposals(prepared, 'S1', [
    { task_id: 'T1', rationale: 'First.' }, { task_id: 'T1', rationale: 'Duplicate.' },
  ]), /invalid_rationales/)
})

test('jointly impossible chores request specific changes before calling the model', () => {
  const prepared = prepareSchedule(fixture({
    members: [members[0]], chores: [chore, { ...chore, id: 'bath', estimated_minutes: 45 }],
    availability: availability.filter((row) => row.user_id === 'a' && row.weekday === 1),
    weekEnd: '2026-12-21', notes: 'Compare the tradeoffs.',
  }))
  assert.equal(prepared.kind, 'needs_input')
  assert.match(prepared.missing.join(' '), /cannot all fit.*2026-12-21.*Add availability/)
})

test('Roomie schedules only due occurrences and leaves manual chores alone', () => {
  const prepared = prepareSchedule(fixture({
    weekEnd: '2027-01-03', notes: 'Review the assignments.',
    chores: [
      { ...chore, assignment_mode: 'ai', ai_due_date: '2026-12-23' },
      { ...chore, id: 'future', frequency: 'one-time', assignment_mode: 'ai', ai_due_date: '2027-01-04' },
      { ...chore, id: 'manual', assignment_mode: 'manual' },
    ],
    history: [{ chore_id: chore.id, assignee_id: 'a', due_date: '2026-12-23', status: 'assigned', effort_minutes: 30 }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.deepEqual(prepared.choices.map((task) => [task.chore_id, task.dates]), [[chore.id, ['2026-12-30']]])
})

test('released assignments do not reserve capacity or block the requested occurrence', () => {
  const prepared = prepareSchedule(fixture({
    chores: [{ ...chore, frequency: 'one-time', assignment_mode: 'ai', ai_due_date: '2026-12-21' }],
    availability: availability.filter((row) => row.user_id === 'a' && row.weekday === 1),
    members: [members[0]], preferences: [preferences[0]], weekEnd: '2026-12-21',
    history: [{ chore_id: chore.id, assignee_id: 'a', due_date: '2026-12-21', status: 'released', effort_minutes: 60 }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.equal(finishSchedule(prepared, [])[0].due_date, '2026-12-21')
})

test('AI recurrence honors the anchor and never schedules before it', () => {
  const prepared = prepareSchedule(fixture({
    weekEnd: '2027-01-03', notes: 'Review the assignments.',
    chores: [{ ...chore, frequency: 'daily', assignment_mode: 'ai', ai_due_date: '2027-01-02' }],
  }))
  assert.equal(prepared.kind, 'ready')
  assert.deepEqual(prepared.choices.map((task) => task.dates[0]), ['2027-01-02', '2027-01-03'])
  const missing = prepareSchedule(fixture({ chores: [{ ...chore, assignment_mode: 'ai', ai_due_date: null }] }))
  assert.equal(missing.kind, 'needs_input')
  assert.equal(missing.fields[0].chore_id, chore.id)
})
