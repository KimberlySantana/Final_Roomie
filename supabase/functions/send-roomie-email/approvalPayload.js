export function canonicalRecipients(recipients) {
  return [...recipients]
    .map(({ id, email }) => ({ id, email }))
    .sort((left, right) => left.id.localeCompare(right.id))
}

export function approvalPayload({ kind, sourceKey, recipients, subject, message }) {
  return JSON.stringify({
    kind,
    sourceKey,
    recipients: canonicalRecipients(recipients),
    subject,
    message,
  })
}

export async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function approvalPayloadHash(payload) {
  return sha256(approvalPayload(payload))
}

export function canSendApprovedProposal(status, approvedHash, currentHash) {
  return status === 'approved' && Boolean(approvedHash) && approvedHash === currentHash
}

export function canApproveProposal(status) {
  return ['pending', 'approved', 'failed'].includes(status)
}

export function existingDeliveryAction(status, failureConfirmed = false) {
  if (status === 'failed' && failureConfirmed) return 'retry'
  if (status === 'failed') return 'confirm_failure'
  if (status === 'sent') return 'duplicate'
  return 'uncertain'
}

export function resendResponseAction(status) {
  if (status >= 200 && status < 300) return 'sent'
  if (status >= 400 && status < 500 && status !== 408 && status !== 409) return 'failed'
  return 'uncertain'
}
