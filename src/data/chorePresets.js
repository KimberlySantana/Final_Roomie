// Editable suggestions, never assignments. Dates are staggered across the
// first week to give the scheduler room to use household availability.
export const chorePresets = [
  { key: 'kitchen', title: 'Clean kitchen counters', description: 'Wipe shared counters and the stovetop.', frequency: 'weekly', minutes: 15, difficulty: 'easy', dayOffset: 0 },
  { key: 'trash', title: 'Take out trash and recycling', description: 'Empty shared bins and replace liners.', frequency: 'weekly', minutes: 15, difficulty: 'easy', dayOffset: 1 },
  { key: 'bathroom', title: 'Clean shared bathroom', description: 'Clean the sink, toilet and shower.', frequency: 'weekly', minutes: 30, difficulty: 'hard', dayOffset: 2 },
  { key: 'floors', title: 'Vacuum shared floors', description: 'Vacuum shared living areas.', frequency: 'weekly', minutes: 25, difficulty: 'medium', dayOffset: 3 },
  { key: 'dust', title: 'Dust shared surfaces', description: 'Dust shelves and shared furniture.', frequency: 'weekly', minutes: 15, difficulty: 'easy', dayOffset: 4 },
]

export function presetForm(preset) {
  return { title: preset.title, description: preset.description, frequency: preset.frequency,
    difficulty: preset.difficulty, estimatedEffort: `${preset.minutes} min` }
}

export function validEffort(value) {
  const text = String(value || '').trim().toLowerCase()
  const plain = /^(\d+)$/.exec(text)
  const parts = /^(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h))?\s*(?:(\d+)\s*(?:minutes?|mins?|m))?$/.exec(text)
  const minutes = plain ? Number(plain[1]) : parts && (Math.round(Number(parts[1] || 0) * 60) + Number(parts[2] || 0))
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440
}

export function starterChoreRows(keys, householdId, userId, startDate, addDays) {
  const selected = new Set(keys)
  return chorePresets.filter((preset) => selected.has(preset.key)).map((preset) => ({
    household_id: householdId, created_by: userId, name: preset.title,
    description: preset.description, frequency: preset.frequency, estimated_minutes: preset.minutes,
    difficulty: preset.difficulty, assignment_mode: 'ai',
    ai_due_date: addDays(startDate, preset.dayOffset), ai_pending: true,
  }))
}
