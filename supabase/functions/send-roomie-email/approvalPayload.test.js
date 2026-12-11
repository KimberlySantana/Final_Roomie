import test from 'node:test'
import assert from 'node:assert/strict'
import { approvalPayloadHash, canApproveProposal, canSendApprovedProposal, existingDeliveryAction, resendResponseAction } from './approvalPayload.js'

const proposal = {
  kind: 'approved_schedule',
  sourceKey: 'plan:plan-1',
  recipients: [{ id: 'b', email: 'b@example.com' }, { id: 'a', email: 'a@example.com' }],
  subject: 'Roomie schedule',
  message: 'Kitchen on Monday',
}

test('recipient ordering does not change the approved payload hash', async () => {
  const reordered = { ...proposal, recipients: [...proposal.recipients].reverse() }
  assert.equal(await approvalPayloadHash(proposal), await approvalPayloadHash(reordered))
})

test('any subject, message, recipient, or source edit changes the approved payload hash', async () => {
  const original = await approvalPayloadHash(proposal)
  for (const change of [
    { subject: 'Edited subject' },
    { message: 'Edited message' },
    { recipients: [{ id: 'a', email: 'changed@example.com' }] },
    { sourceKey: 'plan:plan-2' },
  ]) {
    assert.notEqual(await approvalPayloadHash({ ...proposal, ...change }), original)
  }
})

test('only an approved proposal with an unchanged hash can be sent', () => {
  assert.equal(canSendApprovedProposal('approved', 'same', 'same'), true)
  assert.equal(canSendApprovedProposal('pending', 'same', 'same'), false)
  assert.equal(canSendApprovedProposal('rejected', 'same', 'same'), false)
  assert.equal(canSendApprovedProposal('sent', 'same', 'same'), false)
  assert.equal(canSendApprovedProposal('approved', 'approved-hash', 'edited-hash'), false)
})

test('a failed proposal requires a new explicit approval before it can be sent again', () => {
  assert.equal(canApproveProposal('failed'), true)
  assert.equal(canApproveProposal('pending'), true)
  assert.equal(canApproveProposal('approved'), true)
  assert.equal(canApproveProposal('rejected'), false)
  assert.equal(canApproveProposal('sending'), false)
  assert.equal(canApproveProposal('sent'), false)
  assert.equal(canSendApprovedProposal('failed', 'same', 'same'), false)
})

test('only confirmed failed delivery records are retryable', () => {
  assert.equal(existingDeliveryAction('failed', true), 'retry')
  assert.equal(existingDeliveryAction('failed', false), 'confirm_failure')
  assert.equal(existingDeliveryAction('sent'), 'duplicate')
  assert.equal(existingDeliveryAction('sending'), 'uncertain')
  assert.equal(existingDeliveryAction('unknown'), 'uncertain')
})

test('ambiguous Resend outcomes remain non-retryable', () => {
  assert.equal(resendResponseAction(200), 'sent')
  assert.equal(resendResponseAction(422), 'failed')
  assert.equal(resendResponseAction(401), 'failed')
  assert.equal(resendResponseAction(408), 'uncertain')
  assert.equal(resendResponseAction(409), 'uncertain')
  assert.equal(resendResponseAction(500), 'uncertain')
})
