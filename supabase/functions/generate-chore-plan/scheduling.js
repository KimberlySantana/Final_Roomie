// Shared by the Edge Function and local tests. Dates are household calendar dates;
// weekdays and availability windows are interpreted in each member's local time.
const DAY = 86_400_000

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

const dateNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY
const dateFromNumber = (day) => new Date(day * DAY).toISOString().slice(0, 10)
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay()

function minutes(value) {
  const match = typeof value === 'string' && /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value)
  if (!match) return NaN
  const [, hours, mins, seconds = '00'] = match
  if (+hours > 24 || +mins > 59 || +seconds > 59 || (+hours === 24 && (+mins || +seconds))) return NaN
  return +hours * 60 + +mins + +seconds / 60
}

// Use the longest continuous window per day. This conservative capacity lets
// every proposed chore fit sequentially without inventing specific start times.
export function dailyCapacities(members, availability, dates) {
  const capacities = new Map()
  for (const { user_id: userId } of members) {
    for (const date of dates) {
      const windows = availability.filter((row) => row.user_id === userId && row.weekday === weekday(date))
        .map((row) => [minutes(row.start_time), minutes(row.end_time)])
        .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && start < end)
        .sort((a, b) => a[0] - b[0])
      const merged = []
      for (const window of windows) {
        const last = merged.at(-1)
        if (last && window[0] <= last[1]) last[1] = Math.max(last[1], window[1])
        else merged.push([...window])
      }
      capacities.set(`${userId}:${date}`, Math.floor(Math.max(0, ...merged.map(([start, end]) => end - start))))
    }
  }
  return capacities
}

function monthDate(anchor, offset) {
  const [year, month, day] = anchor.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 + offset, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(day, last))
  return first.toISOString().slice(0, 10)
}

function occurrences(chore, dates, history, anchor) {
  const frequency = String(chore.frequency || '').toLowerCase().trim()
  const existing = history.filter((row) => row.chore_id === chore.id && ['assigned', 'completed'].includes(row.status) && validDate(row.due_date))
  const first = dates[0], last = dates.at(-1)
  if (chore.assignment_mode === 'manual') return { dates: [] }
  if (chore.assignment_mode === 'ai') {
    anchor = chore.ai_due_date
    if (!validDate(anchor)) return { needsAnchor: true }
    if (frequency === 'daily') return { dates: dates.filter((date) => date >= anchor && !existing.some((row) => row.due_date === date)).map((date) => [date]) }
    if (frequency === 'weekly') {
      const due = dates.filter((date) => date >= anchor && (dateNumber(date) - dateNumber(anchor)) % 7 === 0)
      return { dates: due.filter((date) => !existing.some((row) => row.due_date >= anchor &&
        Math.floor((dateNumber(row.due_date) - dateNumber(anchor)) / 7) === Math.floor((dateNumber(date) - dateNumber(anchor)) / 7))).map((date) => [date]) }
    }
  }
  if (frequency === 'daily') return { dates: dates.filter((date) => !existing.some((row) => row.due_date === date)).map((date) => [date]) }
  if (frequency === 'weekly') {
    const weeks = []
    for (let start = 0; start < dates.length; start += 7) {
      const week = dates.slice(start, start + 7)
      if (!existing.some((row) => week.includes(row.due_date))) weeks.push(week)
    }
    return { dates: weeks }
  }
  if (frequency === 'one-time') {
    if (existing.length) return { dates: [] }
    return validDate(anchor) ? { dates: anchor >= first && anchor <= last ? [[anchor]] : [] } : { needsAnchor: true }
  }
  if (!['biweekly', 'monthly'].includes(frequency)) return { unknown: true }
  const base = validDate(anchor) ? anchor : existing.map((row) => row.due_date).filter((date) => date <= last).sort().at(-1)
  if (!base) return { needsAnchor: true }
  const due = []
  // An anchor is the first known due date. Existing occurrences are never recreated.
  if (frequency === 'biweekly') {
    const start = Math.max(0, Math.ceil((dateNumber(first) - dateNumber(base)) / 14))
    for (let i = start; dateNumber(base) + i * 14 <= dateNumber(last); i++) due.push(dateFromNumber(dateNumber(base) + i * 14))
  } else {
    const [by, bm] = base.split('-').map(Number)
    const [fy, fm] = first.split('-').map(Number)
    for (let i = Math.max(0, (fy - by) * 12 + fm - bm); ; i++) {
      const date = monthDate(base, i)
      if (date > last) break
      if (date >= first) due.push(date)
    }
  }
  return { dates: due.filter((date) => !existing.some((row) => row.due_date === date)).map((date) => [date]) }
}

// Search complete schedules before involving the model. Options that fit
// individually can still exceed a roommate's capacity when combined.
function optionHash(value) {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
  return hash >>> 0
}

/** @param {Array<any>} tasks @param {Map<string, number>} capacities @param {Map<string, number>} used
 * @param {Array<any>} preferences @param {Map<string, number>} weekly @param {Map<string, {hard: number, avoided: number}>} burden */
function findSchedules(tasks, capacities, used, preferences, weekly, burden) {
  if (!tasks.length) return { schedules: [], exhausted: false }
  if (tasks.some((task) => !task.options.length)) return { schedules: [], exhausted: false }
  const ordered = [...tasks].sort((a, b) => a.options.length - b.options.length ||
    b.effort_minutes - a.effort_minutes || a.task_id.localeCompare(b.task_id))
  const schedules = [], signatures = new Set()
  let exhausted = false
  for (let seed = 0; seed < 8; seed++) {
    const occupied = new Map(used), load = new Map(weekly), selected = new Map()
    let nodes = 0, limited = false
    const search = (index) => {
      if (index === ordered.length) return true
      if (++nodes > 6000) { limited = true; return false }
      const task = ordered[index]
      const score = (option) => {
        const preference = preferences.find((p) => p.user_id === option.user_id && p.chore_id === task.chore_id)?.preference
        const rank = { prefer: 0, neutral: 1, avoid: 3 }[preference] ?? 2
        const past = burden.get(option.user_id) || { hard: 0, avoided: 0 }
        const difficulty = task.difficulty === 'hard' ? past.hard * 2 : 0
        const avoided = past.avoided * (preference === 'avoid' ? 3 : 1)
        const jitter = optionHash(seed + ':' + task.task_id + ':' + option.user_id + ':' + option.date) / 4294967296
        return rank * (seed % 3 === 0 ? 8 : 2) + difficulty + avoided + (load.get(option.user_id) || 0) / 60 + jitter * (seed ? 12 : 0.01)
      }
      const options = task.options.map((option) => ({ option, score: score(option) })).sort((a, b) => a.score - b.score)
      for (const { option } of options) {
        const key = option.user_id + ':' + option.date, minutes = occupied.get(key) || 0
        if (minutes + task.effort_minutes > (capacities.get(key) || 0)) continue
        const previousLoad = load.get(option.user_id) || 0
        occupied.set(key, minutes + task.effort_minutes)
        load.set(option.user_id, previousLoad + task.effort_minutes)
        selected.set(task.task_id, { task_id: task.task_id, assignee_id: option.user_id, due_date: option.date })
        if (search(index + 1)) return true
        occupied.set(key, minutes); load.set(option.user_id, previousLoad); selected.delete(task.task_id)
        if (limited) return false
      }
      return false
    }
    if (search(0)) {
      const schedule = tasks.map((task) => selected.get(task.task_id))
      const signature = JSON.stringify(schedule)
      if (!signatures.has(signature)) { signatures.add(signature); schedules.push(schedule) }
    } else if (!limited) {
      // An exhaustive search proves infeasibility regardless of option order.
      break
    }
    exhausted ||= limited
  }
  return { schedules, exhausted }
}

/**
 * Build hard constraints before considering a model call. Inputs come from the
 * authenticated household query, never directly from a browser-supplied snapshot.
 * @param {{members: Array<any>, chores: Array<any>, historyChores?: Array<any>, availability: Array<any>, preferences: Array<any>, history: Array<any>, reassignments?: Array<any>, weekStart: string, weekEnd: string, historyConfirmedEmpty: boolean, notes?: string, anchors?: Record<string, string>}} input
 * @returns {{kind: 'needs_input', missing: string[], fields: Array<{chore_id: string, question: string}>} | {kind: 'ready', fixed: Array<any>, choices: Array<any>, candidates: Array<Array<{task_id: string, assignee_id: string, due_date: string}>>, workload: Array<any>, capacities: Map<string, number>, used: Map<string, number>, notes: string}}
 */
export function prepareSchedule(input) {
  const { members, chores, historyChores = chores, availability, preferences, history, reassignments = [], weekStart, weekEnd, historyConfirmedEmpty, notes = '', anchors = {} } = input
  const missing = [], fields = []
  if (!validDate(weekStart) || !validDate(weekEnd) || weekEnd < weekStart || dateNumber(weekEnd) - dateNumber(weekStart) > 30) {
    return { kind: 'needs_input', missing: ['Choose a valid date range of up to 31 days.'], fields }
  }
  const dates = Array.from({ length: dateNumber(weekEnd) - dateNumber(weekStart) + 1 }, (_, i) => dateFromNumber(dateNumber(weekStart) + i))
  const memberIds = new Set(members.map((member) => member.user_id))
  if (!members.length) missing.push('Add at least one active roommate.')
  if (!chores.length) missing.push('Add at least one active chore with its frequency and estimated effort.')
  if (members.some((member) => !availability.some((row) => row.user_id === member.user_id && Number.isInteger(row.weekday) && row.weekday >= 0 && row.weekday <= 6 && minutes(row.start_time) < minutes(row.end_time)))) {
    missing.push('Add a valid availability window for every active roommate.')
  }
  if (members.some((member) => new Set(availability.filter((row) => row.user_id === member.user_id).map((row) => row.timezone).filter(Boolean)).size > 1)) {
    missing.push('Use one availability timezone per roommate before planning.')
  }
  if (members.some((member) => !preferences.some((row) => row.user_id === member.user_id && ['prefer', 'neutral', 'avoid'].includes(row.preference)))) {
    missing.push('Record at least one chore preference (including neutral) for every active roommate.')
  }
  if (!history.length && !historyConfirmedEmpty) missing.push('Confirm that this household has no previous assignment history, or add its history first.')
  if (missing.length) return { kind: 'needs_input', missing, fields }

  const capacities = dailyCapacities(members, availability, dates)
  const used = new Map(), weekly = new Map(), recent = new Map(), repeats = new Map(), burden = new Map()
  if (history.some((row) => memberIds.has(row.assignee_id) && ['assigned', 'completed'].includes(row.status) &&
    (!validDate(row.due_date) || !Number.isInteger(row.effort_minutes) || row.effort_minutes < 1 || row.effort_minutes > 1440))) {
    return { kind: 'needs_input', missing: ['Correct the date and effort on existing assignments before planning.'], fields }
  }
  const reserve = (user, date, duration) => {
    const key = `${user}:${date}`
    used.set(key, (used.get(key) || 0) + duration)
    weekly.set(user, (weekly.get(user) || 0) + duration)
  }
  const difficultyByChore = new Map(historyChores.map((chore) => [chore.id, chore.difficulty]))
  const currentPreference = new Map(preferences.map((row) => [row.user_id + ':' + row.chore_id, row.preference]))
  const recordRecent = (row) => {
    recent.set(row.assignee_id, (recent.get(row.assignee_id) || 0) + row.effort_minutes)
    const key = row.assignee_id + ':' + row.chore_id
    repeats.set(key, (repeats.get(key) || 0) + 1)
    const past = burden.get(row.assignee_id) || { hard: 0, avoided: 0, inferredHard: 0, inferredAvoided: 0 }
    const difficulty = row.difficulty_at_assignment || difficultyByChore.get(row.chore_id)
    const preference = row.preference_at_assignment || currentPreference.get(row.assignee_id + ':' + row.chore_id)
    if (difficulty === 'hard') { past.hard++; if (!row.difficulty_at_assignment) past.inferredHard++ }
    if (preference === 'avoid') { past.avoided++; if (!row.preference_at_assignment) past.inferredAvoided++ }
    burden.set(row.assignee_id, past)
  }
  for (const row of history) {
    if (!memberIds.has(row.assignee_id) || !validDate(row.due_date) || !Number.isInteger(row.effort_minutes) || row.effort_minutes < 1) continue
    if (row.due_date >= weekStart && row.due_date <= weekEnd && ['assigned', 'completed'].includes(row.status)) reserve(row.assignee_id, row.due_date, row.effort_minutes)
    if (row.due_date < weekStart && dateNumber(weekStart) - dateNumber(row.due_date) <= 28 && ['assigned', 'completed', 'released'].includes(row.status)) {
      recordRecent(row)
    }
  }
  for (const row of reassignments) {
    if (memberIds.has(row.previous_assignee_id) && validDate(row.due_date) && row.due_date < weekStart &&
      dateNumber(weekStart) - dateNumber(row.due_date) <= 28 && ['assigned', 'completed'].includes(row.previous_status) &&
      Number.isInteger(row.effort_minutes) && row.effort_minutes > 0) {
      recordRecent({ ...row, assignee_id: row.previous_assignee_id })
    }
  }

  const tasks = []
  for (const chore of chores) {
    if (!Number.isInteger(chore.estimated_minutes) || chore.estimated_minutes < 1 || chore.estimated_minutes > 1440) {
      missing.push(`Set a valid effort estimate for ${chore.name}.`)
      continue
    }
    const occurrence = occurrences(chore, dates, history, anchors[chore.id])
    if (occurrence.needsAnchor) {
      const question = `Enter the first due date for ${chore.name} (${chore.frequency}).`
      missing.push(question); fields.push({ chore_id: chore.id, question })
    } else if (occurrence.unknown) missing.push(`Choose a supported frequency for ${chore.name}.`)
    else for (const possibleDates of occurrence.dates) {
      tasks.push({ task_id: chore.id + '@' + possibleDates[0], chore_id: chore.id, name: chore.name, description: chore.description || '', difficulty: chore.difficulty, effort_minutes: chore.estimated_minutes, dates: possibleDates })
    }
  }
  if (missing.length) return { kind: 'needs_input', missing, fields }
  if (!tasks.length) return { kind: 'needs_input', missing: ['All chores in this date range are already scheduled or have no due occurrence. Review existing assignments or choose a different range.'], fields }
  if (tasks.length > 300) return { kind: 'needs_input', missing: ['This range has too many chore occurrences to plan safely. Choose a shorter range.'], fields }

  const fits = (user, date, duration) => (capacities.get(`${user}:${date}`) || 0) - (used.get(`${user}:${date}`) || 0) >= duration
  const options = (task) => members.flatMap(({ user_id: user }) => task.dates.filter((date) => fits(user, date, task.effort_minutes)).map((date) => ({ user_id: user, date })))
  const baseUsed = new Map(used), baseWeekly = new Map(weekly)
  const fixed = [], undecided = []
  // Allocate constrained tasks first. All remaining choices are passed to the
  // model with their valid dates and remaining capacity.
  tasks.sort((a, b) => options(a).length - options(b).length || b.effort_minutes - a.effort_minutes || a.task_id.localeCompare(b.task_id))
  for (const [index, task] of tasks.entries()) {
    const available = options(task)
    const users = [...new Set(available.map((option) => option.user_id))]
    if (!users.length) { undecided.push(task); continue }
    const pref = (user) => preferences.find((row) => row.user_id === user && row.chore_id === task.chore_id)
    const noNotes = !notes.trim() && users.every((user) => !pref(user)?.notes?.trim())
    const rank = { prefer: 2, neutral: 1, avoid: 0 }
    const measures = (user) => [
      rank[pref(user)?.preference],
      -(weekly.get(user) || 0),
      -(recent.get(user) || 0),
      -(repeats.get(user + ':' + task.chore_id) || 0),
      -(task.difficulty === 'hard' ? burden.get(user)?.hard || 0 : 0),
      -(burden.get(user)?.avoided || 0),
    ]
    // Only resolve a choice when one recorded preference and workload profile
    // is at least as good on every measure and better on one.
    const dominant = users.filter((user) => {
      const scores = measures(user)
      return scores.every(Number.isFinite) && pref(user)?.preference !== 'avoid' && users.every((other) => {
        if (other === user) return true
        const comparison = measures(other)
        return comparison.every(Number.isFinite) && scores.every((score, i) => score >= comparison[i]) &&
          scores.some((score, i) => score > comparison[i])
      })
    })
    const choice = noNotes && users.length === 1 && pref(users[0])?.preference !== 'avoid' ? users[0] :
      noNotes && dominant.length === 1 ? dominant[0] : null
    if (!choice) { undecided.push(task); continue }
    const date = available.filter((option) => option.user_id === choice).map((option) => option.date)
      .sort((a, b) => (used.get(`${choice}:${a}`) || 0) - (used.get(`${choice}:${b}`) || 0) || a.localeCompare(b))[0]
    // Keep a flexible task for the model if fixing this choice would leave
    // another task with no available option.
    reserve(choice, date, task.effort_minutes)
    if ([...undecided, ...tasks.slice(index + 1)].some((other) => !options(other).length)) {
      reserve(choice, date, -task.effort_minutes)
      undecided.push(task)
      continue
    }
    const reason = users.length === 1 ? 'Rule-based: Only this roommate has enough available time for the chore.' : 'Rule-based: This roommate has a stronger combination of recorded preference, scheduled workload, and recent assignment history than the other available roommates.'
    fixed.push({ task_id: task.task_id, chore_id: task.chore_id, assignee_id: choice, due_date: date, effort_minutes: task.effort_minutes, rationale: reason })
  }

  let choices = undecided.map((task) => ({ ...task, options: options(task) }))
  let result = findSchedules(choices, capacities, used, preferences, weekly, burden)
  if (!result.schedules.length && choices.length && fixed.length) {
    // A locally clear choice can block a complete schedule. Reconsider those
    // choices together before asking the household to change its inputs.
    fixed.length = 0
    used.clear(); for (const [key, value] of baseUsed) used.set(key, value)
    weekly.clear(); for (const [key, value] of baseWeekly) weekly.set(key, value)
    choices = tasks.map((task) => ({ ...task, options: options(task) }))
    result = findSchedules(choices, capacities, used, preferences, weekly, burden)
  }
  if (!result.schedules.length && choices.length) {
    const unavailable = choices.filter((task) => !task.options.length).map((task) => task.name)
    const missing = result.exhausted
      ? ['The search could not verify a complete schedule. Try a shorter date range or add availability.']
      : unavailable.length
        ? [`No roommate has enough available time for ${[...new Set(unavailable)].slice(0, 3).join(', ')} in this date range. Add availability, adjust the effort estimate, or revise the dates.`]
        : [`The remaining chores cannot all fit in the available time from ${weekStart} to ${weekEnd}. Add availability, adjust effort estimates, or revise the dates.`]
    return { kind: 'needs_input', missing, fields: [] }
  }
  const workload = members.map(({ user_id }) => ({ user_id, scheduled_minutes: weekly.get(user_id) || 0, recent_minutes: recent.get(user_id) || 0,
    recent_hard_count: burden.get(user_id)?.hard || 0, recent_avoided_count: burden.get(user_id)?.avoided || 0,
    inferred_hard_count: burden.get(user_id)?.inferredHard || 0, inferred_avoided_count: burden.get(user_id)?.inferredAvoided || 0 }))
  return { kind: 'ready', fixed, choices, candidates: result.schedules, workload, capacities, used, notes }
}

// The model selects a complete, server-validated candidate and explains it.
// Short labels avoid asking the model to reproduce UUIDs or combine options.
/** @param {Extract<ReturnType<typeof prepareSchedule>, {kind: 'ready'}>} prepared
 * @param {string} scheduleId @param {Array<{task_id: string, rationale: string}>} rationales */
export function candidateProposals(prepared, scheduleId, rationales) {
  const index = prepared.candidates.findIndex((_, i) => scheduleId === `S${i + 1}`)
  if (index < 0) throw new Error('unknown_candidate')
  if (!Array.isArray(rationales) || rationales.length !== prepared.choices.length) throw new Error('incomplete_rationales')
  const reasons = new Map()
  for (const item of rationales) {
    if (!item || typeof item.task_id !== 'string' || typeof item.rationale !== 'string' || !item.rationale.trim() || reasons.has(item.task_id)) {
      throw new Error('invalid_rationales')
    }
    reasons.set(item.task_id, item.rationale)
  }
  return prepared.candidates[index].map((assignment, i) => {
    const rationale = reasons.get(`T${i + 1}`)
    if (!rationale) throw new Error('invalid_rationales')
    return { ...assignment, rationale }
  })
}

// Reject invented, duplicate, unavailable or over-capacity model assignments.
/** @param {Extract<ReturnType<typeof prepareSchedule>, {kind: 'ready'}>} prepared @param {Array<any>} proposals */
export function finishSchedule(prepared, proposals) {
  const { fixed, choices, capacities, used } = prepared
  if (!Array.isArray(proposals) || proposals.length !== choices.length) throw new Error('The planner did not cover every requested chore.')
  const occupied = new Map(used), seen = new Set(), result = [...fixed]
  for (const proposal of proposals) {
    const task = choices.find((item) => item.task_id === proposal.task_id)
    if (!task || seen.has(task.task_id) || typeof proposal.rationale !== 'string' || !proposal.rationale.trim() ||
      !task.options.some((option) => option.user_id === proposal.assignee_id && option.date === proposal.due_date)) {
      throw new Error('The planner returned an invalid assignment or rationale.')
    }
    seen.add(task.task_id)
    const key = `${proposal.assignee_id}:${proposal.due_date}`
    const total = (occupied.get(key) || 0) + task.effort_minutes
    if (total > (capacities.get(key) || 0)) throw new Error('The planner exceeded a roommate’s available time.')
    occupied.set(key, total)
    result.push({ task_id: task.task_id, chore_id: task.chore_id, assignee_id: proposal.assignee_id, due_date: proposal.due_date, effort_minutes: task.effort_minutes, rationale: proposal.rationale.trim().slice(0, 2000) })
  }
  return result.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.task_id.localeCompare(b.task_id))
}
