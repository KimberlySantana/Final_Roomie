import test from 'node:test'
import assert from 'node:assert/strict'
import { addStarterChores, createHousehold, loadHouseholdData, syncChores, syncPlan } from './liveData.js'
import { createMockAiPlan } from './mockData.js'

function fakeClient(mode, overrides = {}) {
  const calls = []
  const tables = {
    household_members: [{ user_id: 'a', role: 'owner' }],
    profiles: [{ id: 'a', display_name: 'Alex' }],
    households: { id: 'h', name: 'House', invite_code: 'code' },
    chores: [], chore_assignments: [], availability: [], chore_preferences: [],
    chore_completion_events: [],
    chore_assignment_reassignments: [], plan_assignments: [],
    plans: [{ id: 'p', revision: 2, status: 'draft', week_start: '2026-12-21', week_end: '2026-12-27' }],
    plan_votes: [{ voter_id: 'a', vote: 'approve', feedback: null }],
    ...overrides,
  }
  const client = {
    from(table) {
      let fields = ''
      let mutation = false
      const query = {
        select(value) { fields = value; calls.push([table, value]); return query },
        insert(value) { mutation = true; calls.push([table + '.insert', value]); return query },
        update(value) { mutation = true; calls.push([table + '.update', value]); return query },
        eq() { return query }, in() { return query }, gte() { return query }, lte() { return query },
        order() { return query }, limit() { return query }, range() { return query }, single() { return query },
        // Supabase query builders are intentionally awaitable.
        // oxlint-disable-next-line unicorn/no-thenable
        then(resolve, reject) {
          let result = { data: mutation ? { id: 'new-chore' } : tables[table], error: null }
          if (table === 'plans' && fields === 'revision' && mode !== 'modern') {
            result = { data: null, error: { code: mode === 'legacy' ? '42703' : '42501', message: 'Schema check failed' } }
          }
          if (table === 'chores' && fields === 'assignment_mode' && mode === 'legacy') {
            result = { data: null, error: { code: '42703', message: 'Column does not exist' } }
          }
          if (table === 'chore_completion_events' && fields === 'id' && mode === 'legacy') {
            result = { data: null, error: { code: '42P01', message: 'Table does not exist' } }
          }
          return Promise.resolve(result).then(resolve, reject)
        },
      }
      return query
    },
    async rpc(name, args) { calls.push([name, args]); return { data: {}, error: null } },
  }
  return { client, calls }
}

test('legacy schema retains household loading and does not query new tables', async () => {
  const { client, calls } = fakeClient('legacy')
  const data = await loadHouseholdData(client, { householdId: 'h', userId: 'a', asOfDate: '2026-12-18' })
  assert.equal(data.votingAvailable, false)
  assert.equal(data.aiAssignmentAvailable, false)
  assert.equal(data.accountabilityAvailable, false)
  assert.equal(data.household.name, 'House')
  assert.ok(!calls.some(([table]) => ['plan_votes', 'chore_assignment_reassignments'].includes(table)))
  assert.ok(!calls.some(([, fields]) => fields.includes('difficulty_at_assignment')))
  await syncPlan(client, { ...data.plan, revision: null }, { ...data.plan, status: 'approved' })
  assert.equal(calls.at(-1)[0], 'review_plan')
})

test('new schema loads votes and uses revision-aware approval', async () => {
  const { client, calls } = fakeClient('modern')
  const data = await loadHouseholdData(client, { householdId: 'h', userId: 'a', asOfDate: '2026-12-18' })
  assert.equal(data.votingAvailable, true)
  assert.equal(data.aiAssignmentAvailable, true)
  assert.equal(data.accountabilityAvailable, true)
  assert.equal(data.plan.votes[0].vote, 'approve')
  await syncPlan(client, data.plan, { ...data.plan, status: 'approved' })
  assert.equal(calls.at(-1)[0], 'review_plan_revision')
  assert.equal(calls.at(-1)[1].expected_revision, 2)
})

test('permission errors do not silently fall back to legacy mode', async () => {
  const { client } = fakeClient('denied')
  await assert.rejects(loadHouseholdData(client, { householdId: 'h', userId: 'a', asOfDate: '2026-12-18' }), /Could not check the household planning schema/)
})

test('pending AI chores appear unassigned and released history is hidden from the board', async () => {
  const { client } = fakeClient('modern', {
    chores: [{ id: 'k', name: 'Kitchen', active: true, frequency: 'weekly', estimated_minutes: 30,
      assignment_mode: 'ai', ai_due_date: '2026-12-21', ai_pending: true }],
    chore_assignments: [{ id: 'old', chore_id: 'k', assignee_id: 'a', due_date: '2026-12-21',
      status: 'released', effort_minutes: 30 }],
  })
  const data = await loadHouseholdData(client, { householdId: 'h', userId: 'a', asOfDate: '2026-12-18' })
  assert.equal(data.chores.length, 1)
  assert.deepEqual([data.chores[0].assignedTo, data.chores[0].assignmentMode, data.chores[0].dueDate],
    ['', 'ai', '2026-12-21'])
})

const aiChore = { id: 'local', title: 'Kitchen', description: '', frequency: 'weekly', difficulty: 'hard',
  estimatedEffort: '30 min', dueDate: '2026-12-21', assignmentMode: 'ai', assignedTo: '', completed: false }

test('household creation accepts either composite response shape', async () => {
  for (const data of [{ id: 'h' }, [{ id: 'h' }]]) {
    const client = { rpc: async () => ({ data, error: null }) }
    assert.equal((await createHousehold(client, 'Home')).id, 'h')
  }
  await assert.rejects(createHousehold({ rpc: async () => ({ data: [], error: null }) }, 'Home'), /could not be confirmed/)
})

test('starter chores use the existing assignment schema and stop on an older schema', async () => {
  const modern = fakeClient('modern')
  await addStarterChores(modern.client, 'h', 'a', ['kitchen', 'trash'], '2026-12-21')
  const rows = modern.calls.find(([name]) => name === 'chores.insert')[1]
  assert.equal(rows.length, 2)
  assert.ok(rows.every((row) => row.household_id === 'h' && row.created_by === 'a' && row.ai_pending && row.assignment_mode === 'ai'))
  const legacy = fakeClient('legacy')
  await assert.rejects(addStarterChores(legacy.client, 'h', 'a', ['kitchen'], '2026-12-21'))
  assert.ok(!legacy.calls.some(([name]) => name === 'chores.insert'))
})

test('creating an AI chore saves a pending request without an assignment', async () => {
  const { client, calls } = fakeClient('modern')
  await syncChores(client, { householdId: 'h', userId: 'a', aiAssignmentAvailable: true }, [], [aiChore])
  const created = calls.find(([name]) => name === 'chores.insert')[1]
  assert.deepEqual([created.assignment_mode, created.ai_due_date, created.ai_pending], ['ai', '2026-12-21', true])
  assert.ok(!calls.some(([name]) => name === 'chore_assignments.insert'))
})

test('editing assignment mode uses the atomic RPC in both directions', async () => {
  const { client, calls } = fakeClient('modern')
  const manual = { ...aiChore, id: 'assignment', choreId: 'k', assignmentId: 'assignment',
    assignmentMode: 'manual', assignedTo: 'a' }
  await syncChores(client, { householdId: 'h', userId: 'a', aiAssignmentAvailable: true },
    [manual], [{ ...manual, assignmentMode: 'ai', assignedTo: '' }])
  assert.deepEqual(calls.at(-1), ['set_chore_assignment_mode', {
    target_chore_id: 'k', target_assignment_id: 'assignment', requested_mode: 'ai',
    target_due_date: '2026-12-21', target_assignee_id: null, target_minutes: 30,
  }])
  const pending = { ...aiChore, id: 'chore:k', choreId: 'k', assignmentId: null }
  await syncChores(client, { householdId: 'h', userId: 'a', aiAssignmentAvailable: true },
    [pending], [{ ...pending, assignmentMode: 'manual', assignedTo: 'a' }])
  assert.equal(calls.at(-1)[1].requested_mode, 'manual')
  assert.equal(calls.at(-1)[1].target_assignee_id, 'a')
})

test('approved AI assignments keep their mode and can be switched to manual', async () => {
  const { client, calls } = fakeClient('modern', {
    chores: [{ id: 'k', name: 'Kitchen', active: true, frequency: 'weekly', estimated_minutes: 30,
      assignment_mode: 'ai', ai_due_date: '2026-12-21', ai_pending: false }],
    chore_assignments: [{ id: 'assigned', chore_id: 'k', assignee_id: 'a', due_date: '2026-12-21',
      status: 'assigned', effort_minutes: 30 }],
  })
  const data = await loadHouseholdData(client, { householdId: 'h', userId: 'a', asOfDate: '2026-12-18' })
  assert.equal(data.chores[0].assignmentMode, 'ai')
  assert.equal(data.chores[0].assignedTo, 'a')
  await syncChores(client, { householdId: 'h', userId: 'a', aiAssignmentAvailable: true },
    data.chores, [{ ...data.chores[0], assignmentMode: 'manual' }])
  assert.equal(calls.at(-1)[0], 'set_chore_assignment_mode')
  assert.equal(calls.at(-1)[1].target_assignment_id, 'assigned')
  assert.equal(calls.at(-1)[1].requested_mode, 'manual')
})

test('AI assignment cannot be saved against an older schema', async () => {
  const { client, calls } = fakeClient('legacy')
  await assert.rejects(syncChores(client, { householdId: 'h', userId: 'a', aiAssignmentAvailable: false }, [], [aiChore]),
    /requires the new chore assignment migration/)
  assert.deepEqual(calls, [])
})

test('demo drafts include only due AI chores with recorded availability', () => {
  const pending = { ...aiChore, id: 'new', dueDate: '2024-10-24' }
  const plan = createMockAiPlan({ chores: [
    pending, { ...pending, id: 'future', title: 'Future', dueDate: '2024-11-01' },
    { ...pending, id: 'unavailable', title: 'Unavailable', dueDate: '2024-10-20' },
  ] })
  assert.equal(plan.assignments.length, 1)
  assert.equal(plan.assignments[0].choreId, 'new')
  assert.equal(plan.assignments[0].dueDate, pending.dueDate)
  assert.equal(plan.assignments[0].requiresAvailability, true)
  assert.equal(plan.unavailableChores.length, 2)
  assert.equal(pending.assignedTo, '')
})
