import { performance } from 'node:perf_hooks'
import { prepareSchedule, candidateProposals, finishSchedule } from '../supabase/functions/generate-chore-plan/scheduling.js'

// Both policies use the same hard constraints, fixtures and local decision stub.
// The reference consults the stub for every feasible plan. No provider is called.
const members = [{ user_id: 'alex' }, { user_id: 'sam' }]
const chore = { id: 'kitchen', name: 'Kitchen', frequency: 'weekly', estimated_minutes: 30, difficulty: 'hard' }
const availability = members.flatMap(({ user_id }) => Array.from({ length: 7 }, (_, weekday) => ({
  user_id, weekday, start_time: '09:00', end_time: '10:00', timezone: 'UTC',
})))
const preferences = members.map(({ user_id }) => ({ user_id, chore_id: chore.id, preference: 'prefer' }))
const base = { members, chores: [chore], availability, preferences, history: [], historyConfirmedEmpty: true,
  weekStart: '2026-12-21', weekEnd: '2026-12-27' }
const scenarios = [
  ['clear preference', { preferences: [preferences[0], { ...preferences[1], preference: 'neutral' }] }],
  ['only one available', { availability: availability.filter((row) => row.user_id === 'alex' || row.weekday === 2), weekEnd: '2026-12-21' }],
  ['lighter recent workload', { history: [{ chore_id: 'other', assignee_id: 'alex', due_date: '2026-12-18', status: 'completed', effort_minutes: 90 }] }],
  ['competing preferences', {}],
  ['special circumstances', { notes: 'Consider a swap during exam week.' }],
  ['missing availability', { availability: availability.filter((row) => row.user_id === 'alex') }],
]
const iterations = 30
async function run(input, policy) {
  const start = performance.now()
  const prepared = prepareSchedule(input)
  let stubCalls = 0
  const consult = async () => { stubCalls++; return 'S1' }
  if (prepared.kind === 'ready') {
    let proposals = []
    if (policy === 'always-consult' || prepared.choices.length) {
      const schedule = await consult()
      if (prepared.choices.length) proposals = candidateProposals(prepared, schedule,
        prepared.choices.map((_, index) => ({ task_id: 'T' + (index + 1), rationale: 'Local test decision.' })))
    }
    finishSchedule(prepared, proposals)
  }
  return { stubCalls, ms: performance.now() - start, status: prepared.kind }
}

for (const [_, input] of scenarios) for (const policy of ['always-consult', 'hybrid']) await run({ ...base, ...input }, policy)
const results = []
for (const [name, input] of scenarios) {
  const row = { scenario: name }
  for (const policy of ['always-consult', 'hybrid']) {
    let calls = 0, ms = 0, status
    for (let i = 0; i < iterations; i++) {
      const result = await run({ ...base, ...input }, policy)
      calls += result.stubCalls; ms += result.ms; status = result.status
    }
    row[policy] = { status, stub_calls: calls, mean_local_ms: Number((ms / iterations).toFixed(3)) }
  }
  results.push(row)
}
console.log(JSON.stringify({ node: process.version, iterations_per_scenario: iterations,
  provider_calls: 0, token_usage: null, cost_usd: null, results }, null, 2))
