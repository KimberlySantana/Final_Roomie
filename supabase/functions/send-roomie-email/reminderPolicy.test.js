import test from 'node:test'
import assert from 'node:assert/strict'
import { canManageReminder, reminderFingerprint, reminderSource } from './reminderPolicy.js'

const assignment = { id: 'assignment', chore_id: 'chore', assignee_id: 'a', due_date: '2026-12-18',
  status: 'assigned', chores: { name: 'Kitchen' } }

test('reminders have stable per-assignment phases and exclude completed work', async () => {
  const upcoming = reminderSource(assignment, '2026-12-18')
  assert.equal(upcoming.sourceKey, 'reminder:assignment:upcoming')
  assert.equal(reminderSource(assignment, '2026-12-19').sourceKey, 'reminder:assignment:overdue')
  assert.equal(reminderSource({ ...assignment, status: 'missed' }, '2026-12-18').phase, 'overdue')
  assert.equal(reminderSource({ ...assignment, status: 'completed' }, '2026-12-18'), null)
  assert.notEqual(await reminderFingerprint(upcoming), await reminderFingerprint(
    reminderSource({ ...assignment, assignee_id: 'b' }, '2026-12-18')))
  assert.notEqual(await reminderFingerprint(upcoming), await reminderFingerprint(
    reminderSource({ ...assignment, due_date: '2026-12-20' }, '2026-12-18')))
})

test('members can edit their own pending proposals but cannot approve or send', () => {
  const own = { created_by: 'a', status: 'pending' }
  assert.equal(canManageReminder('member', 'prepare', null, 'a'), true)
  for (const action of ['resume', 'save', 'reject']) {
    assert.equal(canManageReminder('member', action, own, 'a'), true)
    assert.equal(canManageReminder('member', action, { ...own, status: 'draft' }, 'a'), true)
    assert.equal(canManageReminder('member', action, own, 'b'), false)
    assert.equal(canManageReminder('member', action, { ...own, status: 'approved' }, 'a'), false)
  }
  for (const action of ['approve', 'send']) {
    assert.equal(canManageReminder('member', action, own, 'a'), false)
    assert.equal(canManageReminder('admin', action, own, 'b'), true)
    assert.equal(canManageReminder('left', action, own, 'a'), false)
    assert.equal(canManageReminder('admin', action, { ...own, status: 'draft' }, 'b'), false)
  }
})
