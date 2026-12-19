import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanExplanation, configuredRates, createPlanningMetrics, modelCallStarted, modelContext, planningMetricsSnapshot, planningRationale } from './planningInsights.js'
import { prepareSchedule } from './scheduling.js'

test('explanations use human names and remove database identifiers from old and new drafts', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000'
  assert.equal(cleanExplanation(`R1 can clean T1 instead of ${id}.`, { R1: 'Alex', T1: 'Kitchen' }),
    'Alex can clean Kitchen instead of a household item.')
  assert.deepEqual(planningRationale('Rule-based: Only Alex is available.'), { source: 'Rule-based', text: 'Only Alex is available.' })
  assert.deepEqual(planningRationale('AI-assisted: Alex prefers it.'), { source: 'AI-assisted', text: 'Alex prefers it.' })
  assert.equal(planningRationale(`Assigned to ${id}`).text, 'Assigned to a household item')
})

test('model context replaces database identifiers with temporary labels', () => {
  const member = '550e8400-e29b-41d4-a716-446655440000', chore = '550e8400-e29b-41d4-a716-446655440001'
  const other = '550e8400-e29b-41d4-a716-446655440002'
  const members = [{ user_id: member }, { user_id: other }]
  const chores = [{ id: chore, name: 'Kitchen', frequency: 'weekly', estimated_minutes: 15 }]
  const prepared = prepareSchedule({ members, chores, availability: members.map(({ user_id }) => ({ user_id, weekday: 1, start_time: '09:00', end_time: '10:00' })),
    preferences: members.map(({ user_id }) => ({ user_id, chore_id: chore, preference: 'prefer' })), history: [], historyConfirmedEmpty: true,
    weekStart: '2026-12-21', weekEnd: '2026-12-27', notes: 'Consider a swap.' })
  assert.equal(prepared.kind, 'ready')
  assert.equal(prepared.choices.length, 1)
  const result = modelContext(prepared, { members, names: new Map([[member, 'Alex']]), chores,
    history: [{ id: member, assignee_id: member, chore_id: chore, due_date: '2026-12-18' }],
    reassignments: [{ previous_assignee_id: other, chore_id: chore }], preferences: [{ user_id: member, chore_id: chore, preference: 'prefer' }],
    weekStart: '2026-12-21', weekEnd: '2026-12-27', notes: '' })
  assert.doesNotMatch(JSON.stringify(result.context), new RegExp(member + '|' + chore + '|' + other))
  assert.equal(result.context.roommates[0].display_name, 'Alex')
})

test('usage and cost include retries and remain unknown when provider data is absent', () => {
  const metrics = createPlanningMetrics(0)
  const rates = { input: 2, cached: 1, output: 4 }
  modelCallStarted(metrics, 10)({ input_tokens: 100, output_tokens: 20, total_tokens: 120, input_tokens_details: { cached_tokens: 40 } }, rates, 30)
  modelCallStarted(metrics, 35)({ input_tokens: 50, output_tokens: 10, total_tokens: 60, input_tokens_details: { cached_tokens: 0 } }, rates, 45)
  assert.deepEqual(planningMetricsSnapshot(metrics, 50), { model_calls: 2, model_response_ms: 30, planning_elapsed_ms: 50,
    usage_complete: true, input_tokens: 150, output_tokens: 30, total_tokens: 180, estimated_cost_usd: 0.00038 })
  modelCallStarted(metrics, 50)(null, rates, 60)
  assert.equal(planningMetricsSnapshot(metrics, 60).total_tokens, null)
  assert.equal(planningMetricsSnapshot(metrics, 60).estimated_cost_usd, null)
  assert.equal(planningMetricsSnapshot(createPlanningMetrics(0), 1).model_calls, 0)
})

test('cost is unavailable without valid configured rates', () => {
  assert.equal(configuredRates(() => ''), null)
  assert.equal(configuredRates(() => '-1'), null)
  const metrics = createPlanningMetrics(0)
  modelCallStarted(metrics, 0)({ input_tokens: 10, output_tokens: 5 }, null, 1)
  assert.equal(planningMetricsSnapshot(metrics, 1).estimated_cost_usd, null)
  assert.equal(planningMetricsSnapshot(metrics, 1).total_tokens, 15)
})
