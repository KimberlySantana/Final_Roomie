import { getEmailDeliveryMetadata } from '../services/emailDelivery.js'

export const mockUser = {
  id: 'casey',
  name: 'Casey',
  initials: 'CA',
  color: 'purple',
  role: 'Admin',
}

export const mockMembers = [
  mockUser,
  { id: 'maya', name: 'Maya', initials: 'MY', color: 'coral', role: 'Roommate', status: 'Home now' },
  { id: 'jordan', name: 'Jordan', initials: 'JO', color: 'blue', role: 'Roommate', status: 'Out until 6pm' },
]

export const mockHousehold = {
  id: 'sunset-house',
  name: 'Sunset House',
  members: mockMembers,
}

export const mockChores = [
  { id: 'recycling', title: 'Take out recycling', description: 'Empty the kitchen and hallway recycling bins before collection.', assignedTo: 'casey', dueDate: '2024-10-24', frequency: 'weekly', estimatedEffort: '10 min', difficulty: 'easy', completed: false, tone: 'lilac', icon: 'recycle' },
  { id: 'kitchen', title: 'Wipe down kitchen', description: 'Clean counters, the stovetop, and the table after the weeknight rush.', assignedTo: 'maya', dueDate: '2024-10-25', frequency: 'daily', estimatedEffort: '15 min', difficulty: 'easy', completed: false, tone: 'peach', icon: 'sparkle' },
  { id: 'living-room', title: 'Vacuum living room', description: 'Vacuum the rug, sofa cushions, and the open floor area.', assignedTo: 'jordan', dueDate: '2024-10-27', frequency: 'weekly', estimatedEffort: '25 min', difficulty: 'medium', completed: false, tone: 'mint', icon: 'home' },
  { id: 'fridge', title: 'Clean out fridge', description: 'Check leftovers, wipe shelves, and make room for the next grocery run.', assignedTo: 'casey', dueDate: '2024-10-20', frequency: 'biweekly', estimatedEffort: '35 min', difficulty: 'hard', completed: false, tone: 'coral', icon: 'home' },
  { id: 'floors', title: 'Mop entryway floors', description: 'Sweep first, then mop the entryway and kitchen walkway.', assignedTo: 'jordan', dueDate: '2024-10-22', frequency: 'weekly', estimatedEffort: '20 min', difficulty: 'medium', completed: false, tone: 'peach', icon: 'home' },
  { id: 'plants', title: 'Water house plants', description: 'Check soil moisture and water the plants that need it.', assignedTo: 'maya', dueDate: '2024-10-23', frequency: 'weekly', estimatedEffort: '10 min', difficulty: 'easy', completed: true, tone: 'mint', icon: 'sun' },
  { id: 'basics', title: 'Restock household basics', description: 'Add paper goods, cleaning supplies, and pantry staples to the shared list.', assignedTo: 'casey', dueDate: '2024-10-21', frequency: 'monthly', estimatedEffort: '20 min', difficulty: 'medium', completed: true, tone: 'lilac', icon: 'plus' },
  { id: 'bathroom', title: 'Wipe down bathroom', description: 'Freshen the sink, mirror, and high-touch surfaces in the bathroom.', assignedTo: 'jordan', dueDate: '2024-10-26', frequency: 'weekly', estimatedEffort: '15 min', difficulty: 'easy', completed: true, tone: 'mint', icon: 'sparkle' },
]

export const mockAsOfDate = '2024-10-24'

export const mockPreferences = {
  casey: { preferred: ['recycling', 'basics'], acceptable: ['plants', 'bathroom'], disliked: ['fridge', 'floors', 'living-room', 'kitchen'] },
  maya: { preferred: ['plants', 'kitchen'], acceptable: ['recycling', 'bathroom', 'basics'], disliked: ['fridge', 'floors', 'living-room'] },
  jordan: { preferred: ['living-room', 'floors'], acceptable: ['fridge', 'bathroom'], disliked: ['recycling', 'kitchen', 'plants', 'basics'] },
}

export const mockAvailability = {
  casey: { '2024-10-21': 'available', '2024-10-22': 'available', '2024-10-23': 'unavailable', '2024-10-24': 'available', '2024-10-25': 'available', '2024-10-26': 'unavailable', '2024-10-27': 'available' },
  maya: { '2024-10-21': 'available', '2024-10-22': 'unavailable', '2024-10-23': 'available', '2024-10-24': 'available', '2024-10-26': 'available', '2024-10-27': 'unavailable' },
  jordan: { '2024-10-21': 'unavailable', '2024-10-22': 'available', '2024-10-23': 'available', '2024-10-24': 'unavailable', '2024-10-25': 'unavailable', '2024-10-26': 'available', '2024-10-27': 'available' },
}

export function getMember(memberId, members = mockMembers) {
  return members.find((member) => member.id === memberId) || { id: memberId, name: 'Unassigned', initials: '?', color: 'purple' }
}

export function isOverdue(chore, asOfDate = mockAsOfDate) {
  return !chore.completed && !['skipped', 'released'].includes(chore.status) &&
    (chore.status === 'missed' || chore.dueDate < asOfDate)
}

export function getChoreSets(chores = mockChores, asOfDate = mockAsOfDate) {
  const sorted = [...chores].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  return {
    upcoming: sorted.filter((chore) => !chore.completed && !['skipped', 'released'].includes(chore.status) && !isOverdue(chore, asOfDate)),
    overdue: sorted.filter((chore) => isOverdue(chore, asOfDate)),
    completed: sorted.filter((chore) => chore.completed).reverse(),
  }
}

export function getHouseholdMetrics(chores = mockChores) {
  const assigned = chores.length
  const completed = chores.filter((chore) => chore.completed).length
  return {
    assigned,
    completed,
    remaining: assigned - completed,
    completionPercentage: assigned ? Math.round((completed / assigned) * 100) : 0,
  }
}

export function getRoommateSummaries(chores = mockChores, members = mockMembers) {
  return members.map((member) => {
    const assigned = chores.filter((chore) => chore.assignedTo === member.id)
    const completed = assigned.filter((chore) => chore.completed).length
    return {
      ...member,
      assignedChores: assigned.length,
      completedChores: completed,
      completionPercentage: assigned.length ? Math.round((completed / assigned.length) * 100) : 0,
    }
  })
}

export function getMemberChores(memberId, chores = mockChores) {
  return chores.filter((chore) => chore.assignedTo === memberId).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

export function getMemberChoreMetrics(memberId, chores = mockChores, asOfDate = mockAsOfDate) {
  const assigned = getMemberChores(memberId, chores)
  const completed = assigned.filter((chore) => chore.completed)
  const overdue = assigned.filter((chore) => isOverdue(chore, asOfDate))
  const upcoming = assigned.filter((chore) => !chore.completed && !['skipped', 'released'].includes(chore.status) && !isOverdue(chore, asOfDate))
  return {
    assigned,
    completed,
    overdue,
    upcoming,
    completionPercentage: assigned.length ? Math.round((completed.length / assigned.length) * 100) : 0,
  }
}

export function normalizePreferences(preferences = {}) {
  const categories = ['preferred', 'acceptable', 'disliked']
  const normalized = {}
  categories.forEach((category) => {
    normalized[category] = []
  })
  categories.forEach((category) => {
    ;(preferences[category] || []).forEach((choreId) => {
      if (!categories.some((otherCategory) => normalized[otherCategory].includes(choreId))) normalized[category].push(choreId)
    })
  })
  return normalized
}

export function getAvailabilityStatus(availability = {}, memberId, dateString) {
  return availability[memberId]?.[dateString] || 'unspecified'
}

export function updateAvailability(availability = {}, memberId, dateString, status) {
  const next = { ...availability, [memberId]: { ...availability[memberId] } }
  if (status === 'unspecified') delete next[memberId][dateString]
  else next[memberId][dateString] = status
  return next
}

export function getWeekDates(referenceDate = mockAsOfDate, weekOffset = 0) {
  const date = new Date(`${referenceDate}T12:00:00`)
  const mondayOffset = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - mondayOffset + (weekOffset * 7))
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(date)
    day.setDate(date.getDate() + index)
    return day.toISOString().slice(0, 10)
  })
}

export function formatCalendarDay(dateString) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(new Date(`${dateString}T12:00:00`))
}

export function formatCalendarDate(dateString) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${dateString}T12:00:00`))
}

export function formatWeekRange(weekDates) {
  if (!weekDates?.length) return ''
  const start = new Date(`${weekDates[0]}T12:00:00`)
  const end = new Date(`${weekDates[weekDates.length - 1]}T12:00:00`)
  const startLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(start)
  const endLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(end)
  return `${startLabel} – ${endLabel}`
}

export function getPreferenceCategory(preferences = {}, choreId) {
  const normalized = normalizePreferences(preferences)
  return ['preferred', 'acceptable', 'disliked'].find((category) => normalized[category].includes(choreId)) || 'acceptable'
}

export function createMockAiPlan({ chores = mockChores, household = mockHousehold, preferences = mockPreferences, availability = mockAvailability, asOfDate = mockAsOfDate } = {}) {
  const weekDates = getWeekDates(asOfDate, 0)
  const dueDateOffsets = [3, 1, 5, 2, 4, 6]
  const pending = chores.filter((chore) => chore.assignmentMode === 'ai' && !chore.assignedTo && weekDates.includes(chore.dueDate))
  const unavailable = chores.filter((chore) => chore.assignmentMode === 'ai' && !chore.assignedTo && !weekDates.includes(chore.dueDate))
    .map((chore) => `${chore.title} is outside this planning week.`)
  const requestedAssignments = pending.flatMap((chore) => {
    const available = household.members.filter((member) => getAvailabilityStatus(availability, member.id, chore.dueDate) === 'available')
    if (!available.length) { unavailable.push(`Add availability for ${chore.title} on its due date.`); return [] }
    const rank = { preferred: 0, acceptable: 1, disliked: 2 }
    available.sort((a, b) => rank[getPreferenceCategory(preferences[a.id], chore.id)] - rank[getPreferenceCategory(preferences[b.id], chore.id)])
    const member = available[0]
    return [{ id: `demo-assignment-${chore.id}`, choreId: chore.id, title: chore.title,
      description: chore.description, assignedTo: member.id, originalAssignedTo: member.id,
      dueDate: chore.dueDate, originalDueDate: chore.dueDate, difficulty: chore.difficulty,
      estimatedEffort: chore.estimatedEffort, conflict: false, manuallyModified: false, requiresAvailability: true,
      explanation: `${member.name} has recorded availability on the requested due date.` }]
  })
  const candidates = chores.filter((chore) => !chore.completed && chore.assignedTo).slice(0, 6)
  const existingAssignments = candidates.map((chore, index) => {
    const assignedTo = chore.assignedTo || household.members[index % household.members.length]?.id
    const dueDate = weekDates[dueDateOffsets[index % dueDateOffsets.length]]
    const member = getMember(assignedTo, household.members)
    const preference = getPreferenceCategory(preferences[assignedTo], chore.id)
    const availabilityStatus = getAvailabilityStatus(availability, assignedTo, dueDate)
    const conflict = availabilityStatus === 'unavailable'
    const preferenceText = preference === 'preferred' ? 'marked this kind of chore preferred' : preference === 'disliked' ? 'has marked this chore as disliked' : 'can accept this chore'
    const availabilityText = conflict ? `${member.name} is marked unavailable on ${formatCalendarDate(dueDate)}` : availabilityStatus === 'available' ? `${member.name} is available on ${formatCalendarDate(dueDate)}` : 'availability is still open for this date'
    const previousText = chore.assignedTo === assignedTo ? 'This keeps the recent rotation familiar.' : 'This balances the recent rotation.'
    return {
      id: `demo-assignment-${chore.id}`,
      choreId: chore.id,
      title: chore.title,
      description: chore.description,
      assignedTo,
      originalAssignedTo: assignedTo,
      dueDate,
      originalDueDate: dueDate,
      difficulty: chore.difficulty,
      estimatedEffort: chore.estimatedEffort,
      explanation: `${member.name} ${preferenceText}; ${availabilityText}. ${previousText}`,
      conflict,
      manuallyModified: false,
    }
  })
  return {
    id: 'demo-ai-plan-2024-10-21',
    label: 'Demonstration AI plan',
    status: 'pending',
    weekStart: weekDates[0],
    weekEnd: weekDates[weekDates.length - 1],
    assignments: [...requestedAssignments, ...existingAssignments],
    unavailableChores: unavailable,
    rejectionReason: '',
  }
}

export function createMockNotifications({ chores = mockChores, household = mockHousehold, asOfDate = mockAsOfDate } = {}) {
  const { upcoming, overdue } = getChoreSets(chores.filter((chore) => chore.assignedTo), asOfDate)
  const notifications = []
  upcoming.filter((chore) => !chore.completed).slice(0, 3).forEach((chore) => {
    const member = getMember(chore.assignedTo, household.members)
    notifications.push({ id: `upcoming-${chore.id}`, type: 'upcoming', channel: 'in-app', choreName: chore.title, assignedTo: chore.assignedTo, message: `${member.name}'s chore is coming up soon.`, date: chore.dueDate, read: false, delivery: { inApp: { enabled: true }, email: getEmailDeliveryMetadata('upcoming') } })
  })
  overdue.forEach((chore) => {
    const member = getMember(chore.assignedTo, household.members)
    notifications.push({ id: `overdue-${chore.id}`, type: 'overdue', channel: 'in-app', choreName: chore.title, assignedTo: chore.assignedTo, message: `${member.name}'s chore is past its due date and needs attention.`, date: chore.dueDate, read: false, delivery: { inApp: { enabled: true }, email: getEmailDeliveryMetadata('overdue') } })
  })
  notifications.push({ id: 'schedule-approved-demo', type: 'schedule', channel: 'in-app', choreName: 'Weekly chore schedule', assignedTo: null, message: 'The household approved the chore schedule for the week of Oct 14.', date: '2024-10-20', read: true, delivery: { inApp: { enabled: true }, email: getEmailDeliveryMetadata('schedule-approved') } })
  return notifications
}

export const mockNotifications = createMockNotifications()

export function formatDueDate(dateString, asOfDate = mockAsOfDate) {
  if (dateString === asOfDate) return 'Today'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${dateString}T12:00:00`))
}
