export function choreState(chore, today) {
  if (chore.completed || chore.status === 'completed') return 'completed'
  if (!chore.assignedTo) return 'unassigned'
  if (chore.status === 'skipped') return 'skipped'
  if (chore.status === 'missed' || chore.dueDate < today) return 'overdue'
  return 'upcoming'
}

export function accountabilityStart(today) {
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 27)
  return date.toISOString().slice(0, 10)
}

// Rate measures assigned chores due in the last 28 days, including today.
// Future, unassigned, skipped and released occurrences are excluded.
export function completionRates(members, chores, today) {
  const start = accountabilityStart(today)
  return members.map((member) => {
    const due = chores.filter((chore) => chore.assignedTo === member.id && chore.dueDate >= start &&
      chore.dueDate <= today && !['released', 'skipped'].includes(chore.status))
    const completed = due.filter((chore) => chore.completed || chore.status === 'completed').length
    return { ...member, due: due.length, completed, rate: due.length ? Math.round(completed / due.length * 100) : null }
  })
}

export function completionRateLabel(rate) {
  return rate == null ? '—' : `${rate}%`
}

// Include completed occurrences even if the assignment was later removed.
// Events are supplied newest first so a later reopening takes precedence.
export function accountabilityAssignments(rows, events) {
  const seen = new Set(rows.map((row) => row.id))
  const result = rows.map((row) => ({ id: row.id, assignedTo: row.assignee_id, dueDate: row.due_date,
    status: row.status, completed: row.status === 'completed' }))
  for (const event of events) {
    if (seen.has(event.assignment_id)) continue
    seen.add(event.assignment_id)
    if (event.event_type === 'completed') result.push({ id: event.assignment_id, assignedTo: event.assignee_id,
      dueDate: event.due_date, status: 'completed', completed: true })
  }
  return result
}

export function completionLabel(timestamp) {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return 'Completion time unavailable'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp))
}

export function demoCompletionEvents(chores) {
  return chores.filter((chore) => chore.completed).map((chore) => ({
    id: `legacy-${chore.id}`, assignment_id: chore.id, chore_id: chore.choreId || chore.id,
    chore_name: chore.title, assignee_id: chore.assignedTo, actor_id: chore.completedBy || null,
    event_type: 'completed', occurred_at: chore.completedAt || null, legacy: true,
  }))
}
