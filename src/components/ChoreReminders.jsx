import { useCallback, useEffect, useState } from 'react'
import { choreState } from '../data/accountability'
import { formatDueDate, getMember } from '../data/mockData'
import { Icon } from './Shared'

const assignmentFromSource = (source) => /^reminder:([0-9a-f-]{36}):(upcoming|overdue)$/i.exec(source || '')?.[1] || ''

export default function ChoreReminders({ live, chores, members, asOfDate, focusId }) {
  const [assignmentId, setAssignmentId] = useState(focusId || '')
  const [proposals, setProposals] = useState([])
  const [proposal, setProposal] = useState(null)
  const [approved, setApproved] = useState(false)
  const [confirmedFailure, setConfirmedFailure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const loadProposals = live?.loadReminderProposals
  const refresh = useCallback(async () => {
    if (!loadProposals) return
    try { setProposals(await loadProposals()) }
    catch (problem) { setError(problem.message || 'Could not load reminders.') }
  }, [loadProposals])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => { if (focusId) setAssignmentId(focusId) }, [focusId])
  if (!live?.accountabilityAvailable) return null

  const eligible = chores.filter((chore) => chore.assignmentId && ['upcoming', 'overdue'].includes(choreState(chore, asOfDate)))
  const request = async (action, details) => {
    setBusy(true); setError(''); setNotice('')
    try {
      return await live.deliverEmail({ action, kind: 'chore_reminder', household_id: live.householdId, ...details })
    } catch (problem) { setError(problem.message || 'Could not update the reminder.'); return null }
    finally { setBusy(false) }
  }
  const open = async (action, id, assignment) => {
    const result = await request(action, { assignment_id: assignment, ...(id ? { proposal_id: id } : {}) })
    if (!result) return
    setProposal({ ...result, assignment_id: assignment }); setApproved(false); setConfirmedFailure(false)
    await refresh()
  }
  const payload = () => ({ proposal_id: proposal.proposal_id, assignment_id: proposal.assignment_id,
    recipient_ids: proposal.recipients.map((recipient) => recipient.id), subject: proposal.subject,
    message: proposal.message, confirm_failed_delivery: confirmedFailure })
  const save = async () => {
    if (await request('save', payload())) { setNotice('Reminder saved for household admin review.'); setProposal(null); await refresh() }
  }
  const approve = async () => {
    if (await request('approve', payload())) { setApproved(true); setNotice('This exact reminder is approved. Send when ready.'); await refresh() }
  }
  const send = async () => {
    const result = await request('send', payload())
    setApproved(false); setProposal(null)
    if (result) setNotice('Reminder sent through Resend.')
    await refresh()
  }
  const reject = async (id, assignment) => {
    if (await request('reject', { proposal_id: id, assignment_id: assignment })) {
      setProposal(null); setApproved(false); setNotice('Reminder rejected. Nothing was sent.'); await refresh()
    }
  }
  const canProceed = proposal && proposal.subject.trim() && proposal.message.trim() &&
    !['sent', 'sending'].includes(proposal.previous_delivery?.status) &&
    (!proposal.previous_delivery?.requires_confirmation || confirmedFailure)
  return <section className="panel reminder-center">
    <div className="plan-section-heading"><div><p className="eyebrow">A helpful check-in</p><h2>Chore email reminders</h2></div><Icon name="bell" size={18} /></div>
    <p className="workload-note">Prepare a gentle reminder for the assigned roommate. An owner or admin must approve the exact email before sending. One reminder is allowed per upcoming or overdue phase.</p>
    <div className="reminder-prepare"><label className="email-field"><span>Open chore</span>
      <select value={assignmentId} onChange={(event) => setAssignmentId(event.target.value)}>
        <option value="">Choose a chore</option>{eligible.map((chore) => <option key={chore.assignmentId} value={chore.assignmentId}>
          {chore.title} · {getMember(chore.assignedTo, members).name} · {formatDueDate(chore.dueDate, asOfDate)} · {choreState(chore, asOfDate)}
        </option>)}
      </select></label><button type="button" className="outline-button" disabled={busy || !eligible.some((chore) => chore.assignmentId === assignmentId)}
        onClick={() => open('prepare', null, assignmentId)}>Prepare reminder</button></div>
    {proposal && <div className="reminder-editor">
      <h3>Review reminder</h3><p>To {proposal.recipients.map((recipient) => recipient.email).join(', ')}</p>
      <label className="email-field"><span>Subject</span><input value={proposal.subject} maxLength={180}
        onChange={(event) => { setApproved(false); setProposal({ ...proposal, subject: event.target.value }) }} /></label>
      <label className="email-field"><span>Message</span><textarea rows={6} value={proposal.message} maxLength={12000}
        onChange={(event) => { setApproved(false); setProposal({ ...proposal, message: event.target.value }) }} /></label>
      {proposal.previous_delivery?.status === 'sent' && <p role="alert">This reminder was already delivered.</p>}
      {proposal.previous_delivery?.status === 'sending' && <p role="alert">Delivery is uncertain. Retry is blocked.</p>}
      {proposal.previous_delivery?.status === 'failed' && <p>Previous delivery failed. {proposal.previous_delivery.error_message}</p>}
      {proposal.previous_delivery?.requires_confirmation && <label><input type="checkbox" checked={confirmedFailure}
        onChange={(event) => setConfirmedFailure(event.target.checked)} /> I verified in Resend that the previous attempt was rejected.</label>}
      <div className="email-actions">
        <button type="button" className="text-button" disabled={busy} onClick={() => reject(proposal.proposal_id, proposal.assignment_id)}>Reject</button>
        {live.isAdmin ? approved
          ? <button type="button" className="primary-button" disabled={busy} onClick={send}>Send approved reminder</button>
          : <button type="button" className="primary-button" disabled={busy || !canProceed} onClick={approve}>Approve reminder</button>
          : <button type="button" className="primary-button" disabled={busy || !proposal.subject.trim() || !proposal.message.trim()} onClick={save}>Submit for admin review</button>}
      </div>
    </div>}
    <div className="reminder-queue"><div className="plan-section-heading"><h3>Reminder proposals</h3>
      <button type="button" className="text-button" disabled={busy} onClick={() => { setError(''); refresh() }}>Refresh</button></div>
      {proposals.length ? proposals.map((item) => {
        const id = assignmentFromSource(item.source_key)
        const editable = ['draft', 'pending', 'approved', 'failed'].includes(item.status) && (live.isAdmin || item.created_by === live.userId && ['draft', 'pending'].includes(item.status))
        return <div className="reminder-queue-row" key={item.id}><div><strong>{item.subject}</strong><small>{item.status}</small></div>
          {editable && <button type="button" className="text-button" disabled={busy} onClick={() => open('resume', item.id, id)}>Review</button>}
          {editable && ['draft', 'pending', 'approved'].includes(item.status) && <button type="button" className="text-button" disabled={busy} onClick={() => reject(item.id, id)}>Reject</button>}
        </div>
      }) : <p className="workload-note">No reminder proposals yet.</p>}
    </div>
    {error && <p className="email-error" role="alert">{error}</p>}{notice && <p className="email-success" role="status">{notice}</p>}
  </section>
}
