// The household history uses assignment-time snapshots when available.
// Older rows may have no difficulty or preference snapshot.
export function buildFairnessHistory(members, assignments, reassignments, chores, startDate, endDate, preferences = []) {
  const templates = new Map(chores.map((chore) => [chore.id, chore]))
  const currentPreferences = new Map(preferences.map((row) => [row.user_id + ':' + row.chore_id, row.preference]))
  const result = Object.fromEntries(members.map((member) => [member.id, {
    assigned: 0, completed: 0, minutes: 0, completedMinutes: 0, hard: 0, avoided: 0, entries: [],
  }]))
  const add = (userId, row, reassigned = false) => {
    const member = result[userId]
    if (!member || row.due_date < startDate || row.due_date > endDate || !['assigned', 'completed'].includes(row.status)) return
    const minutes = Number(row.effort_minutes) || 0
    const template = templates.get(row.chore_id)
    const difficulty = row.difficulty_at_assignment || template?.difficulty || null
    const preference = row.preference_at_assignment || currentPreferences.get(userId + ':' + row.chore_id) || null
    member.assigned += 1
    member.minutes += minutes
    if (row.status === 'completed') { member.completed += 1; member.completedMinutes += minutes }
    if (difficulty === 'hard') member.hard += 1
    if (preference === 'avoid') member.avoided += 1
    member.entries.push({
      id: row.id, title: template?.name || 'Chore', date: row.due_date, minutes,
      status: row.status, difficulty, preference, reassigned,
      estimatedDifficulty: !row.difficulty_at_assignment && Boolean(difficulty),
      estimatedPreference: !row.preference_at_assignment && Boolean(preference),
    })
  }
  assignments.forEach((row) => {
    if (row.status === 'released') add(row.assignee_id, { ...row, status: 'assigned' }, true)
    else add(row.assignee_id, row)
  })
  reassignments.forEach((row) => add(row.previous_assignee_id, { ...row, status: row.previous_status }, true))
  Object.values(result).forEach((member) => member.entries.sort((a, b) => b.date.localeCompare(a.date)))
  return result
}
