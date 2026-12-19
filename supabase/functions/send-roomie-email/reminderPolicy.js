import { sha256 } from './approvalPayload.js'

export function relatedChoreName(value) {
  const row = Array.isArray(value) ? value[0] : value
  return row && typeof row.name === 'string' ? row.name : 'Chore'
}

export function reminderSource(assignment, today) {
  if (!assignment || !['assigned', 'missed'].includes(assignment.status) || !/^\d{4}-\d{2}-\d{2}$/.test(assignment.due_date)) return null
  const phase = assignment.status === 'missed' || assignment.due_date < today ? 'overdue' : 'upcoming'
  return {
    phase,
    sourceKey: `reminder:${assignment.id}:${phase}`,
    fingerprintInput: JSON.stringify([assignment.id, assignment.chore_id, assignment.assignee_id,
      assignment.due_date, relatedChoreName(assignment.chores), assignment.status]),
  }
}

export async function reminderFingerprint(source) {
  return sha256(source.fingerprintInput)
}

// Members can prepare and edit their own pending reminders. Only an active
// owner or admin may approve or send any household email.
export function canManageReminder(role, action, proposal, userId) {
  if (proposal?.status === 'draft' && proposal.created_by !== userId) return false
  if (['owner', 'admin'].includes(role)) return true
  if (role !== 'member') return false
  if (action === 'prepare') return true
  return ['resume', 'save', 'reject'].includes(action) &&
    proposal?.created_by === userId && ['draft', 'pending'].includes(proposal.status)
}
