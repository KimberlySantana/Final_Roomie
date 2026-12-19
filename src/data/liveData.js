// Live data layer: reads a household from Supabase and maps it into the same
// shapes the demo screens use (see mockData.js), then writes UI changes back.
//
// Mapping between the UI and the database:
//   UI chore row      = one chore_assignments row joined with its chores template
//                       (an active chore with no assignment shows as "Unassigned").
//   UI preferences    = chore_preferences: preferred/acceptable/disliked = prefer/neutral/avoid.
//   UI availability   = weekly availability windows. A weekday with a window is
//                       "available"; once a roommate has any window, the other
//                       weekdays count as "unavailable". Weekday 0 = Sunday.
//   UI AI plan        = the household's most recent plans row + plan_assignments.
import { getEmailDeliveryMetadata } from '../services/emailDelivery.js'
import { getChoreSets, getMember } from './mockData.js'
import { buildFairnessHistory } from './fairness.js'
import { accountabilityAssignments } from './accountability.js'
import { starterChoreRows } from './chorePresets.js'

const memberColors = ['purple', 'coral', 'blue']
const preferenceToDb = { preferred: 'prefer', acceptable: 'neutral', disliked: 'avoid' }
const preferenceFromDb = { prefer: 'preferred', neutral: 'acceptable', avoid: 'disliked' }
const preferenceWeight = { prefer: 1, neutral: 0, avoid: -1 }

export function toDateString(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00`)
  date.setDate(date.getDate() + days)
  return toDateString(date)
}

function weekdayOf(dateString) {
  return new Date(`${dateString}T12:00:00`).getDay()
}

export function parseEffortMinutes(value, fallback = 15) {
  // Accepts "15", "15 min", "1 hour", "1h 30m", "1.5 hrs".
  const text = String(value || '').toLowerCase()
  const hours = text.match(/(\d+(?:\.\d+)?)\s*h/)
  const minutes = text.match(/(\d+)\s*m/)
  const plain = text.match(/^\s*(\d+)\s*$/)
  let total = 0
  if (hours) total += Math.round(parseFloat(hours[1]) * 60)
  if (minutes) total += parseInt(minutes[1], 10)
  if (!hours && !minutes && plain) total = parseInt(plain[1], 10)
  if (!total) total = fallback
  return Math.min(1440, Math.max(1, total))
}

function toneFor(difficulty) {
  return difficulty === 'hard' ? 'peach' : difficulty === 'medium' ? 'mint' : 'lilac'
}

function iconFor(frequency) {
  if (frequency === 'daily') return 'sparkle'
  if (frequency === 'weekly') return 'home'
  if (frequency === 'one-time') return 'check'
  return 'calendar'
}

function initialsFor(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length > 1) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return (parts[0] || '?').slice(0, 2).toUpperCase()
}

function friendlyError(error, fallback) {
  const message = error?.message || ''
  if (error?.code === '42501' || /row-level security|permission denied/i.test(message)) return fallback
  return message || fallback
}

function check(result, fallback) {
  if (result.error) throw new Error(friendlyError(result.error, fallback))
  return result.data
}

// Updates and deletes blocked by row-level security return zero rows, not an error.
function checkRows(result, fallback) {
  const rows = check(result, fallback)
  if (!rows || rows.length === 0) throw new Error(fallback)
  return rows
}

async function loadPagedRows(makeQuery, fallback) {
  const rows = []
  for (let offset = 0; offset < 20000; offset += 500) {
    const page = check(await makeQuery().range(offset, offset + 499), fallback)
    rows.push(...page)
    if (page.length < 500) return rows
  }
  throw new Error('This household has too much history to load safely. Contact your administrator.')
}

// ---------------------------------------------------------------- loading ---

export async function loadMemberships(supabase, userId) {
  const rows = check(await supabase
    .from('household_members')
    .select('household_id, role, households(id, name, invite_code)')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('joined_at', { ascending: true }), 'Could not load your households.')
  return rows.filter((row) => row.households)
}

export async function loadHouseholdData(supabase, { householdId, userId, asOfDate }) {
  // Keep the existing household experience usable before the additive migration
  // is applied. Only a missing column indicates the older schema.
  const capability = await supabase.from('plans').select('revision').limit(1)
  const votingAvailable = !capability.error
  if (capability.error && !['42703', 'PGRST204'].includes(capability.error.code)) {
    throw new Error(friendlyError(capability.error, 'Could not check the household planning schema.'))
  }
  const modeCapability = await supabase.from('chores').select('assignment_mode').limit(1)
  const aiAssignmentAvailable = !modeCapability.error
  if (modeCapability.error && !['42703', 'PGRST204'].includes(modeCapability.error.code)) {
    throw new Error(friendlyError(modeCapability.error, 'Could not check chore assignment options.'))
  }
  const eventCapability = await supabase.from('chore_completion_events').select('id').limit(1)
  const accountabilityAvailable = !eventCapability.error
  if (eventCapability.error && !['42P01', 'PGRST205'].includes(eventCapability.error.code)) {
    throw new Error(friendlyError(eventCapability.error, 'Could not check chore accountability history.'))
  }
  const choreFields = 'id, name, description, frequency, estimated_minutes, difficulty, active, created_at'
    + (aiAssignmentAvailable ? ', assignment_mode, ai_due_date, ai_pending' : '')
  const assignmentFields = 'id, chore_id, assignee_id, plan_id, due_date, status, effort_minutes, recorded_by, completed_at'
    + (votingAvailable ? ', difficulty_at_assignment, preference_at_assignment' : '')
    + (accountabilityAvailable ? ', completed_by' : '')
  const planFields = 'id, status, week_start, week_end, review_notes, skill_name, skill_hash, model, created_at'
    + (votingAvailable ? ', revision' : '')
  const [membersResult, choresResult, assignmentsResult, availabilityResult, preferencesResult, planResult, householdResult] = await Promise.all([
    supabase.from('household_members').select('user_id, role, joined_at').eq('household_id', householdId).eq('status', 'active').order('joined_at', { ascending: true }),
    supabase.from('chores').select(choreFields).eq('household_id', householdId).order('created_at', { ascending: true }),
    loadPagedRows(() => supabase.from('chore_assignments').select(assignmentFields).eq('household_id', householdId).order('due_date', { ascending: true }).order('id'), 'Could not load chore assignments.'),
    supabase.from('availability').select('id, user_id, weekday, start_time, end_time').eq('household_id', householdId),
    supabase.from('chore_preferences').select('id, user_id, chore_id, preference').eq('household_id', householdId),
    supabase.from('plans').select(planFields).eq('household_id', householdId).order('created_at', { ascending: false }).limit(1),
    supabase.from('households').select('id, name, invite_code').eq('id', householdId).single(),
  ])

  const memberRows = check(membersResult, 'Could not load roommates.')
  const choreRows = check(choresResult, 'Could not load chores.')
  const assignmentRows = assignmentsResult
  const availabilityRows = check(availabilityResult, 'Could not load availability.')
  const preferenceRows = check(preferencesResult, 'Could not load preferences.')
  const planRows = check(planResult, 'Could not load the AI plan.')
  const householdRow = check(householdResult, 'Could not load the household.')

  const memberIds = memberRows.map((row) => row.user_id)
  const profileRows = memberIds.length
    ? check(await supabase.from('profiles').select('id, display_name').in('id', memberIds), 'Could not load roommate profiles.')
    : []

  // Current user first, then everyone else in join order.
  const orderedMembers = [...memberRows].sort((a, b) => (a.user_id === userId ? -1 : b.user_id === userId ? 1 : 0))
  const members = orderedMembers.map((row, index) => {
    const name = profileRows.find((profile) => profile.id === row.user_id)?.display_name || 'Roommate'
    return {
      id: row.user_id,
      name,
      initials: initialsFor(name),
      color: memberColors[index % memberColors.length],
      role: row.role === 'owner' ? 'Owner' : row.role === 'admin' ? 'Admin' : 'Roommate',
      dbRole: row.role,
      status: 'Household member',
    }
  })
  const user = members.find((member) => member.id === userId) || { id: userId, name: 'You', initials: 'ME', color: 'purple', role: 'Roommate', dbRole: 'member' }
  const household = { id: householdRow.id, name: householdRow.name, inviteCode: householdRow.invite_code, members }

  const choresById = new Map(choreRows.map((row) => [row.id, row]))
  const activeChores = choreRows.filter((row) => row.active)
  const templateFields = (row) => ({
    choreId: row.id,
    title: row.name,
    description: row.description || '',
    frequency: row.frequency,
    difficulty: row.difficulty || 'easy',
    tone: toneFor(row.difficulty),
    icon: iconFor(row.frequency),
  })

  const chores = []
  const assignedChoreIds = new Set()
  assignmentRows.forEach((row) => {
    if (row.status === 'released') return
    const template = choresById.get(row.chore_id)
    if (!template?.active) return
    assignedChoreIds.add(row.chore_id)
    chores.push({
      ...templateFields(template),
      id: row.id,
      assignmentId: row.id,
      assignedTo: row.assignee_id,
      assignmentMode: template.assignment_mode === 'ai' ? 'ai' : 'manual',
      dueDate: row.due_date,
      estimatedEffort: `${row.effort_minutes} min`,
      completed: row.status === 'completed',
      completedAt: row.completed_at || null,
      completedBy: row.completed_by || null,
      status: row.status,
    })
  })
  activeChores.filter((row) => row.ai_pending || (!assignedChoreIds.has(row.id) && row.assignment_mode !== 'ai')).forEach((row) => {
    chores.push({ ...templateFields(row), id: `chore:${row.id}`, assignmentId: null, assignedTo: '',
      assignmentMode: row.ai_pending ? 'ai' : '', dueDate: row.ai_due_date || asOfDate,
      estimatedEffort: `${row.estimated_minutes} min`, completed: false, status: 'unassigned' })
  })

  const preferenceChores = activeChores.map((row) => ({ ...templateFields(row), id: row.id }))

  const preferences = {}
  members.forEach((member) => { preferences[member.id] = { preferred: [], acceptable: [], disliked: [] } })
  preferenceRows.forEach((row) => {
    const category = preferenceFromDb[row.preference]
    if (preferences[row.user_id] && category && choresById.get(row.chore_id)?.active) preferences[row.user_id][category].push(row.chore_id)
  })

  const availability = buildAvailabilityMap(members, availabilityRows, asOfDate)
  const historyStart = addDays(asOfDate, -27)
  const reassignments = votingAvailable ? await loadPagedRows(() => supabase.from('chore_assignment_reassignments')
    .select('id, chore_id, previous_assignee_id, due_date, effort_minutes, previous_status, difficulty_at_assignment, preference_at_assignment')
    .eq('household_id', householdId).gte('due_date', historyStart).lte('due_date', asOfDate).order('due_date').order('id'), 'Could not load workload history.') : []
  const fairness = buildFairnessHistory(members, assignmentRows, reassignments, choreRows, historyStart, asOfDate, preferenceRows)
  const completionEvents = accountabilityAvailable ? await loadPagedRows(() => supabase.from('chore_completion_events')
    .select('id, assignment_id, chore_id, chore_name, assignee_id, due_date, actor_id, event_type, occurred_at, legacy')
    .eq('household_id', householdId).order('occurred_at', { ascending: false, nullsFirst: false }).order('id'),
  'Could not load completion history.') : []

  let plan = emptyPlan(asOfDate)
  const latestPlan = planRows[0]
  if (latestPlan) {
    const [assignmentResult, voteResult, runResult] = await Promise.all([supabase
      .from('plan_assignments')
      .select('id, chore_id, assignee_id, due_date, effort_minutes, rationale')
      .eq('plan_id', latestPlan.id)
      .order('due_date', { ascending: true }), votingAvailable ? supabase.from('plan_votes')
      .select('voter_id, vote, feedback, updated_at').eq('plan_id', latestPlan.id).eq('revision', latestPlan.revision).order('voter_id') : { data: [], error: null },
      supabase.from('agent_runs').select('input_summary').eq('household_id', householdId)
        .eq('plan_id', latestPlan.id).order('started_at', { ascending: false }).limit(1)])
    const planAssignments = check(assignmentResult, 'Could not load the AI plan.')
    const votes = check(voteResult, 'Could not load plan votes.')
    plan = {
      id: latestPlan.id,
      revision: latestPlan.revision,
      votes,
      status: latestPlan.status === 'approved' ? 'approved' : latestPlan.status === 'rejected' ? 'rejected' : 'pending',
      weekStart: latestPlan.week_start,
      weekEnd: latestPlan.week_end,
      rejectionReason: latestPlan.review_notes || '',
      model: latestPlan.model,
      skillName: latestPlan.skill_name,
      skillHash: latestPlan.skill_hash,
      planningMetrics: runResult.error ? null : runResult.data?.[0]?.input_summary?.planning_metrics || null,
      assignments: planAssignments.map((row) => {
        const template = choresById.get(row.chore_id)
        return {
          id: row.id,
          choreId: row.chore_id,
          title: template?.name || 'Chore',
          description: template?.description || '',
          assignedTo: row.assignee_id,
          originalAssignedTo: row.assignee_id,
          dueDate: row.due_date,
          originalDueDate: row.due_date,
          difficulty: template?.difficulty || 'easy',
          estimatedEffort: `${row.effort_minutes} min`,
          explanation: row.rationale,
          conflict: false,
          manuallyModified: false,
        }
      }),
    }
  }

  const accountabilityChores = accountabilityAssignments(assignmentRows, completionEvents)
  return { user, household, chores, preferenceChores, preferences, availability, availabilityRows, assignmentRows, fairness, historyStart, votingAvailable, aiAssignmentAvailable, accountabilityAvailable, completionEvents, accountabilityChores, plan }
}

export async function loadReminderProposals(supabase, householdId) {
  return check(await supabase.from('email_approval_proposals')
    .select('id, source_key, status, created_by, subject, created_at')
    .eq('household_id', householdId).eq('kind', 'chore_reminder')
    .order('created_at', { ascending: false }).limit(100), 'Could not load reminder proposals.')
}

export function emptyPlan(asOfDate) {
  return { id: null, status: 'none', weekStart: asOfDate, weekEnd: addDays(asOfDate, 6), assignments: [], rejectionReason: '' }
}

function buildAvailabilityMap(members, rows, asOfDate) {
  const map = {}
  members.forEach((member) => {
    const weekdays = new Set(rows.filter((row) => row.user_id === member.id).map((row) => row.weekday))
    map[member.id] = {}
    if (weekdays.size === 0) return
    for (let offset = -7 * 26; offset <= 7 * 78; offset += 1) {
      const date = addDays(asOfDate, offset)
      map[member.id][date] = weekdays.has(weekdayOf(date)) ? 'available' : 'unavailable'
    }
  })
  return map
}

// --------------------------------------------------------------- writing ---

export async function createHousehold(supabase, name) {
  const result = check(await supabase.rpc('create_household', { household_name: name }), 'Could not create the household.')
  const household = Array.isArray(result) ? result[0] : result
  if (!household?.id) throw new Error('Household creation could not be confirmed. Refresh before trying again.')
  return household
}

export async function addStarterChores(supabase, householdId, userId, keys, startDate) {
  const rows = starterChoreRows(keys, householdId, userId, startDate, addDays)
  if (!rows.length) return
  // Do not create incomplete legacy chores if the assignment migration is absent.
  check(await supabase.from('chores').select('assignment_mode').limit(1), 'Starter chores require the chore assignment migration.')
  check(await supabase.from('chores').insert(rows), 'Could not add starter chores.')
}

export async function joinHousehold(supabase, inviteCode) {
  return check(await supabase.rpc('join_household', { invite: inviteCode }), 'Could not join that household.')
}

export async function syncChores(supabase, { householdId, userId, aiAssignmentAvailable }, previous, next) {
  const previousById = new Map(previous.map((chore) => [chore.id, chore]))
  const nextById = new Map(next.map((chore) => [chore.id, chore]))
  const adminOnly = 'Only the household owner or an admin can change chore details.'

  for (const chore of next) {
    const before = previousById.get(chore.id)
    const minutes = parseEffortMinutes(chore.estimatedEffort)
    if (chore.assignmentMode === 'ai' && !aiAssignmentAvailable) {
      throw new Error('Roomie assignment requires the new chore assignment migration.')
    }

    if (!before) {
      const created = check(await supabase.from('chores').insert({
        household_id: householdId,
        name: chore.title,
        description: chore.description || null,
        frequency: chore.frequency || 'one-time',
        estimated_minutes: minutes,
        difficulty: chore.difficulty || 'easy',
        created_by: userId,
        ...(aiAssignmentAvailable ? {
          assignment_mode: chore.assignmentMode === 'ai' ? 'ai' : 'manual',
          ai_due_date: chore.assignmentMode === 'ai' ? chore.dueDate : null,
          ai_pending: chore.assignmentMode === 'ai',
        } : {}),
      }).select('id').single(), 'Only the household owner or an admin can add chores.')
      if (chore.assignmentMode !== 'ai' && chore.assignedTo) await insertAssignment(supabase, householdId, userId, created.id, chore, minutes)
      continue
    }

    const templateChanged = before.title !== chore.title || before.description !== chore.description || before.frequency !== chore.frequency || before.difficulty !== chore.difficulty || before.estimatedEffort !== chore.estimatedEffort
    if (templateChanged) {
      checkRows(await supabase.from('chores').update({
        name: chore.title,
        description: chore.description || null,
        frequency: chore.frequency || 'one-time',
        estimated_minutes: minutes,
        difficulty: chore.difficulty || 'easy',
      }).eq('id', chore.choreId).select('id'), adminOnly)
    }

    const changeToAi = chore.assignmentMode === 'ai' &&
      (before.assignmentMode !== 'ai' || before.dueDate !== chore.dueDate)
    const changeToManual = chore.assignmentMode === 'manual' && (!before.assignmentId || before.assignmentMode === 'ai')
    if (aiAssignmentAvailable && (changeToAi || changeToManual)) {
      check(await supabase.rpc('set_chore_assignment_mode', {
        target_chore_id: chore.choreId, target_assignment_id: before.assignmentId || null,
        requested_mode: chore.assignmentMode, target_due_date: chore.dueDate,
        target_assignee_id: chore.assignmentMode === 'ai' ? null : chore.assignedTo,
        target_minutes: minutes,
      }), adminOnly)
      continue
    }

    const assignmentChanged = before.assignedTo !== chore.assignedTo || before.dueDate !== chore.dueDate || before.completed !== chore.completed || before.estimatedEffort !== chore.estimatedEffort
    if (!assignmentChanged) continue
    if (chore.assignmentId) {
      if (!chore.assignedTo) throw new Error('Choose a roommate for this chore.')
      checkRows(await supabase.from('chore_assignments').update({
        assignee_id: chore.assignedTo,
        due_date: chore.dueDate,
        effort_minutes: minutes,
        status: chore.completed ? 'completed' : 'assigned',
        completed_at: chore.completed ? new Date().toISOString() : null,
      }).eq('id', chore.assignmentId).select('id'), 'Only the assigned roommate, the person who assigned it, or a household admin can change this chore.')
    } else if (chore.assignedTo) {
      await insertAssignment(supabase, householdId, userId, chore.choreId, chore, minutes)
    }
  }

  for (const chore of previous) {
    if (nextById.has(chore.id)) continue
    if (chore.assignmentId) {
      checkRows(await supabase.from('chore_assignments').delete().eq('id', chore.assignmentId).select('id'), 'Only the person who assigned this chore or a household admin can delete it.')
    }
    const stillUsed = next.some((other) => other.choreId === chore.choreId)
    if (!stillUsed) {
      checkRows(await supabase.from('chores').update({ active: false }).eq('id', chore.choreId).select('id'), 'Only the household owner or an admin can remove chores.')
    }
  }
}

async function insertAssignment(supabase, householdId, userId, choreId, chore, minutes) {
  check(await supabase.from('chore_assignments').insert({
    household_id: householdId,
    chore_id: choreId,
    assignee_id: chore.assignedTo,
    due_date: chore.dueDate,
    status: chore.completed ? 'completed' : 'assigned',
    completed_at: chore.completed ? new Date().toISOString() : null,
    effort_minutes: minutes,
    recorded_by: userId,
  }), 'Could not assign this chore.')
}

export async function syncPreferences(supabase, { householdId, userId }, previous, next) {
  const changedMembers = Object.keys(next).filter((memberId) => JSON.stringify(next[memberId]) !== JSON.stringify(previous[memberId]))
  if (changedMembers.some((memberId) => memberId !== userId)) throw new Error('You can only change your own chore preferences.')
  if (!changedMembers.includes(userId)) return

  const rows = []
  Object.entries(next[userId] || {}).forEach(([category, choreIds]) => {
    const preference = preferenceToDb[category]
    if (!preference) return
    choreIds.forEach((choreId) => rows.push({ household_id: householdId, user_id: userId, chore_id: choreId, preference, weight: preferenceWeight[preference] }))
  })
  if (rows.length) {
    check(await supabase.from('chore_preferences').upsert(rows, { onConflict: 'household_id,user_id,chore_id' }), 'Could not save your preferences.')
  }
}

export async function syncAvailability(supabase, { householdId, userId, timezone }, previous, next, windows) {
  const before = previous[userId] || {}
  const after = next[userId] || {}
  const desired = new Map()
  new Set([...Object.keys(before), ...Object.keys(after)]).forEach((date) => {
    if ((before[date] || 'unspecified') !== (after[date] || 'unspecified')) desired.set(weekdayOf(date), after[date] === 'available')
  })

  const mine = windows.filter((row) => row.user_id === userId)
  for (const [weekday, wantAvailable] of desired) {
    const existing = mine.filter((row) => row.weekday === weekday)
    if (wantAvailable && existing.length === 0) {
      check(await supabase.from('availability').insert({ household_id: householdId, user_id: userId, weekday, start_time: '08:00', end_time: '22:00', timezone }), 'Could not save your availability.')
    } else if (!wantAvailable && existing.length > 0) {
      checkRows(await supabase.from('availability').delete().in('id', existing.map((row) => row.id)).select('id'), 'Could not save your availability.')
    }
  }
}

export async function syncPlan(supabase, previous, next) {
  if (!next.id) return
  if (previous.status === 'pending' && (next.status === 'approved' || next.status === 'rejected')) {
    const args = {
      target_plan_id: next.id, requested_decision: next.status,
      review_note: next.status === 'rejected' ? next.rejectionReason || null : null,
    }
    if (previous.revision != null) args.expected_revision = previous.revision
    check(await supabase.rpc(previous.revision == null ? 'review_plan' : 'review_plan_revision', args),
      'Only the household owner or an admin can approve or reject a plan.')
    return
  }
  const beforeById = new Map(previous.assignments.map((assignment) => [assignment.id, assignment]))
  const changes = next.assignments.flatMap((assignment) => {
    const before = beforeById.get(assignment.id)
    if (!before || (before.assignedTo === assignment.assignedTo && before.dueDate === assignment.dueDate)) return []
    return [{ id: assignment.id, assignee_id: assignment.assignedTo, due_date: assignment.dueDate }]
  })
  if (changes.length) {
    if (previous.revision == null) {
      for (const change of changes) {
        checkRows(await supabase.from('plan_assignments').update({ assignee_id: change.assignee_id, due_date: change.due_date })
          .eq('id', change.id).select('id'), 'Only the draft creator or a household owner or admin can edit it.')
      }
    } else {
      check(await supabase.rpc('revise_plan_assignments', {
        target_plan_id: next.id, expected_revision: previous.revision, changes,
      }), 'Only the draft creator or a household owner or admin can edit it.')
    }
  }
}

export async function castPlanVote(supabase, plan, vote, feedback) {
  return check(await supabase.rpc('cast_plan_vote', {
    target_plan_id: plan.id, expected_revision: plan.revision, requested_vote: vote, vote_feedback: feedback || null,
  }), 'Could not save your vote. Refresh the draft and try again.')
}

export async function generatePlan(supabase, { householdId, weekStart, weekEnd, historyConfirmedEmpty, notes = '', anchors = {} }) {
  const { data, error } = await supabase.functions.invoke('generate-chore-plan', {
    body: { household_id: householdId, week_start: weekStart, week_end: weekEnd, history_confirmed_empty: historyConfirmedEmpty, special_circumstances: notes, chore_anchors: anchors },
  })
  if (!error) return { ok: true, data }
  let body = null
  try { body = await error.context?.json() } catch { body = null }
  if (body?.status === 'needs_input') return { ok: false, missing: body.missing_inputs || [], fields: body.clarification_fields || [] }
  return { ok: false, message: body?.message || error.message || 'The AI planner could not create a draft.' }
}

export async function deliverRoomieEmail(supabase, payload) {
  const { data, error } = await supabase.functions.invoke('send-roomie-email', { body: payload })
  if (error) {
    let message = error.message
    try { message = (await error.context?.json())?.message || message } catch { /* keep invoke error */ }
    throw new Error(message || 'Email delivery failed.')
  }
  return data
}

// ------------------------------------------------------- notifications ---

export function buildLiveNotifications({ chores, household, asOfDate, plan }) {
  const { upcoming, overdue } = getChoreSets(chores.filter((chore) => chore.assignedTo), asOfDate)
  const notifications = []
  upcoming.filter((chore) => !chore.completed && chore.dueDate <= addDays(asOfDate, 3)).forEach((chore) => {
    const member = getMember(chore.assignedTo, household.members)
    notifications.push({ id: `upcoming-${chore.id}`, type: 'upcoming', channel: 'in-app', choreName: chore.title, assignedTo: chore.assignedTo, message: `${member.name}'s chore is coming up soon.`, date: chore.dueDate, read: false, delivery: { inApp: { enabled: true }, email: getEmailDeliveryMetadata('upcoming') } })
  })
  overdue.forEach((chore) => {
    const member = getMember(chore.assignedTo, household.members)
    notifications.push({ id: `overdue-${chore.id}`, type: 'overdue', channel: 'in-app', choreName: chore.title, assignedTo: chore.assignedTo, message: `${member.name}'s chore is past its due date and needs attention.`, date: chore.dueDate, read: false, delivery: { inApp: { enabled: true }, email: getEmailDeliveryMetadata('overdue') } })
  })
  if (plan?.id && plan.status === 'approved') {
    notifications.push({ id: `schedule-approved-${plan.id}`, type: 'schedule', channel: 'in-app', choreName: 'Weekly chore schedule', assignedTo: null, message: `The household approved the chore schedule for the week of ${plan.weekStart}.`, date: plan.weekStart, read: false, delivery: { inApp: { enabled: true }, email: getEmailDeliveryMetadata('schedule-approved') } })
  }
  return notifications
}
