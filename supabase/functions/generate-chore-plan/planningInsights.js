const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi

// Model labels are temporary, and old drafts may contain database UUIDs.
export function cleanExplanation(value, labels = {}) {
  return String(value || '').replace(/\b[TRCS]\d+\b/g, (label) => labels[label] || 'the proposed item')
    .replace(UUID, 'a household item').trim()
}

export function planningRationale(value) {
  const text = cleanExplanation(value)
  if (text.startsWith('Rule-based: ')) return { source: 'Rule-based', text: text.slice(12) }
  if (text.startsWith('AI-assisted: ')) return { source: 'AI-assisted', text: text.slice(13) }
  if (text.startsWith('Manually revised')) return { source: 'Manual change', text }
  return { source: 'Planning rationale', text }
}

export function modelContext(prepared, { members, names, chores, history, reassignments, preferences, weekStart, weekEnd, notes }) {
  const labels = {}
  const people = new Map(members.map((member, index) => {
    const label = 'R' + (index + 1)
    labels[label] = names.get(member.user_id) || 'Roommate ' + (index + 1)
    return [member.user_id, label]
  }))
  const items = new Map(chores.map((chore, index) => {
    const label = 'C' + (index + 1)
    labels[label] = chore.name
    return [chore.id, label]
  }))
  const tasks = new Map(prepared.choices.map((task, index) => {
    const label = 'T' + (index + 1)
    labels[label] = task.name
    return [task.task_id, label]
  }))
  const scheduleIds = prepared.candidates.map((_, index) => 'S' + (index + 1))
  const taskIds = [...tasks.values()]
  const person = (id) => people.get(id) || null
  const chore = (id) => items.get(id) || null
  const context = {
    date_range: { week_start: weekStart, week_end: weekEnd },
    roommates: members.map((member) => ({ roommate: person(member.user_id), display_name: labels[person(member.user_id)] })),
    tasks: prepared.choices.map((task) => ({ task_id: tasks.get(task.task_id), chore: chore(task.chore_id),
      name: task.name, description: task.description, difficulty: task.difficulty, effort_minutes: task.effort_minutes })),
    candidate_schedules: prepared.candidates.map((schedule, index) => ({ schedule_id: scheduleIds[index],
      assignments: schedule.map((item) => ({ task_id: tasks.get(item.task_id), roommate: person(item.assignee_id), due_date: item.due_date })) })),
    fixed_assignments: prepared.fixed.map((item) => ({ chore: chore(item.chore_id), roommate: person(item.assignee_id),
      due_date: item.due_date, effort_minutes: item.effort_minutes })),
    workload: prepared.workload.map(({ user_id, ...metrics }) => ({ roommate: person(user_id), ...metrics })),
    preferences: preferences.map(({ user_id, chore_id, preference, notes: note }) => ({
      roommate: person(user_id), chore: chore(chore_id), preference, notes: note || '' })),
    previous_assignments: history.filter((row) => row.due_date < weekStart && people.has(row.assignee_id)).slice(0, 500)
      .map(({ id: _id, assignee_id, chore_id, ...row }) => ({ ...row, roommate: person(assignee_id), chore: chore(chore_id) })),
    previous_reassignments: reassignments.filter((row) => people.has(row.previous_assignee_id)).slice(0, 500)
      .map(({ previous_assignee_id, chore_id, ...row }) => ({ ...row, roommate: person(previous_assignee_id), chore: chore(chore_id) })),
    special_circumstances: notes,
  }
  return { context, labels, scheduleIds, taskIds }
}

export function createPlanningMetrics(now = performance.now()) {
  return { started: now, model_calls: 0, response_ms: 0, input_tokens: 0, output_tokens: 0,
    total_tokens: 0, usage_complete: true, estimated_cost_usd: 0 }
}

export function modelCallStarted(metrics, now = performance.now()) {
  metrics.model_calls++
  return (usage, rates, end = performance.now()) => {
    metrics.response_ms += Math.max(0, end - now)
    const input = usage?.input_tokens, output = usage?.output_tokens
    if (!Number.isInteger(input) || input < 0 || !Number.isInteger(output) || output < 0) {
      metrics.usage_complete = false
      metrics.estimated_cost_usd = null
      return
    }
    metrics.input_tokens += input
    metrics.output_tokens += output
    metrics.total_tokens += Number.isInteger(usage.total_tokens) ? usage.total_tokens : input + output
    const cached = usage.input_tokens_details?.cached_tokens
    if (metrics.estimated_cost_usd === null || !rates || (rates.cached !== undefined &&
      (!Number.isInteger(cached) || cached < 0 || cached > input))) {
      metrics.estimated_cost_usd = null
      return
    }
    const cachedCount = rates.cached === undefined ? 0 : cached
    metrics.estimated_cost_usd += ((input - cachedCount) * rates.input + cachedCount * (rates.cached || 0) +
      output * rates.output) / 1_000_000
  }
}

export function planningMetricsSnapshot(metrics, now = performance.now()) {
  return { model_calls: metrics.model_calls, model_response_ms: Math.round(metrics.response_ms),
    planning_elapsed_ms: Math.round(Math.max(0, now - metrics.started)), usage_complete: metrics.usage_complete,
    input_tokens: metrics.usage_complete ? metrics.input_tokens : null,
    output_tokens: metrics.usage_complete ? metrics.output_tokens : null,
    total_tokens: metrics.usage_complete ? metrics.total_tokens : null,
    estimated_cost_usd: metrics.estimated_cost_usd === null ? null : Number(metrics.estimated_cost_usd.toFixed(8)) }
}

export function configuredRates(get) {
  const parse = (name) => {
    const raw = get(name)
    return typeof raw === 'string' && raw.trim() && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : undefined
  }
  const input = parse('OPENAI_INPUT_USD_PER_MILLION'), output = parse('OPENAI_OUTPUT_USD_PER_MILLION')
  const cached = parse('OPENAI_CACHED_INPUT_USD_PER_MILLION')
  return input === undefined || output === undefined ? null : { input, output, cached }
}
