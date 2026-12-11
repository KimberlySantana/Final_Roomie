import { useState } from 'react'
import { Icon } from './Shared'

export default function EmailApproval({ live, kind, planId = null }) {
  const [proposal, setProposal] = useState(null)
  const [recipientIds, setRecipientIds] = useState([])
  const [confirmFailedDelivery, setConfirmFailedDelivery] = useState(false)
  const [approved, setApproved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  if (!live?.deliverEmail) return null
  const prepare = async () => {
    setBusy(true); setError(''); setStatus('')
    try { const next = await live.deliverEmail({ action: 'prepare', kind, household_id: live.householdId, ...(planId ? { plan_id: planId } : {}) }); setProposal(next); setRecipientIds(next.recipients.map((recipient) => recipient.id)); setConfirmFailedDelivery(false); setApproved(false) }
    catch (problem) { setError(problem.message || 'Could not prepare email.') }
    finally { setBusy(false) }
  }
  const approvalPayload = () => ({ proposal_id: proposal.proposal_id, kind, household_id: live.householdId, recipient_ids: recipientIds, confirm_failed_delivery: confirmFailedDelivery, ...(planId ? { plan_id: planId } : {}), subject: proposal.subject, message: proposal.message })
  const approve = async () => {
    if (!proposal) return
    setBusy(true); setError(''); setStatus('')
    try { await live.deliverEmail({ action: 'approve', ...approvalPayload() }); setApproved(true); setStatus('This exact recipient list and message are approved. Send when ready.') }
    catch (problem) { setApproved(false); setError(problem.message || 'Could not record email approval.') }
    finally { setBusy(false) }
  }
  const send = async () => {
    if (!proposal) return
    setBusy(true); setError(''); setStatus('')
    try {
      const result = await live.deliverEmail({ action: 'send', ...approvalPayload() })
      setStatus(`Email delivered to ${result.recipient_count} household members.`); setProposal(null)
    } catch (problem) { setApproved(false); setProposal(null); setError(problem.message || 'Email delivery failed.') }
    finally { setBusy(false) }
  }
  return <section className="panel email-approval">
    <div className="plan-section-heading"><div><p className="eyebrow">Human approval required</p><h2>Email household</h2></div><Icon name="bell" size={18} /></div>
    {!proposal ? <button type="button" className="outline-button" disabled={busy} onClick={prepare}>{busy ? 'Preparing…' : 'Prepare email preview'} <Icon name="arrow" size={14} /></button> : <>
      <fieldset className="email-field"><legend>Recipients</legend><div className="email-recipients">{proposal.recipients.map((recipient) => <label key={recipient.id}><input type="checkbox" checked={recipientIds.includes(recipient.id)} onChange={(event) => { setApproved(false); setRecipientIds((current) => event.target.checked ? [...current, recipient.id] : current.filter((id) => id !== recipient.id)) }} />{recipient.email}</label>)}</div></fieldset>
      <label className="email-field"><span>Subject</span><input value={proposal.subject} maxLength={180} onChange={(event) => { setApproved(false); setProposal({ ...proposal, subject: event.target.value }) }} /></label>
      <label className="email-field"><span>Message</span><textarea value={proposal.message} maxLength={12000} rows={8} onChange={(event) => { setApproved(false); setProposal({ ...proposal, message: event.target.value }) }} /></label>
      {proposal.previous_delivery?.status === 'sent' && <p className="email-retry-note email-retry-note-blocked" role="alert">An email for these assignments has already been delivered. Duplicate delivery is blocked.</p>}
      {proposal.previous_delivery?.status === 'sending' && <p className="email-retry-note email-retry-note-blocked" role="alert">A previous attempt is still in progress or its result is uncertain. Roomie will block retries until it is reviewed.</p>}
      {proposal.previous_delivery?.status === 'failed' && <div className="email-retry-note"><strong>Previous attempt was rejected</strong>{proposal.previous_delivery.error_message && <span>{proposal.previous_delivery.error_message}</span>}</div>}
      {proposal.previous_delivery?.requires_confirmation && <label className="email-failure-confirmation"><input type="checkbox" checked={confirmFailedDelivery} onChange={(event) => setConfirmFailedDelivery(event.target.checked)} /><span>I verified in Resend that the previous attempt was rejected and was not delivered.</span></label>}
      <p className="email-safety-note">Choose recipients and review or edit the message before approving. Sending cannot be undone.</p>
      <div className="email-actions"><button type="button" className="text-button" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await live.deliverEmail({ action: 'reject', ...approvalPayload() }); setProposal(null); setApproved(false); setStatus('Email rejected. Nothing was sent.') } catch (problem) { setError(problem.message || 'Could not reject email.') } finally { setBusy(false) } }}>Reject email</button>{approved ? <button type="button" className="primary-button" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send approved email'} <Icon name="check" size={14} /></button> : <button type="button" className="primary-button" disabled={busy || !recipientIds.length || !proposal.subject.trim() || !proposal.message.trim() || ['sent', 'sending'].includes(proposal.previous_delivery?.status) || (proposal.previous_delivery?.requires_confirmation && !confirmFailedDelivery)} onClick={approve}>{busy ? 'Recording approval…' : 'Approve email'} <Icon name="check" size={14} /></button>}</div>
    </>}
    {error && <p className="email-error" role="alert">{error}</p>}{status && <p className="email-success" role="status">{status}</p>}
  </section>
}
