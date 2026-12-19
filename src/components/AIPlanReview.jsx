import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './Shared'
import { formatCalendarDate, formatWeekRange, getAvailabilityStatus, getMember } from '../data/mockData'

const statusDetails = {
  pending: { label: 'Draft — Pending Approval', tone: 'pending' },
  approved: { label: 'Approved', tone: 'approved' },
  rejected: { label: 'Rejected', tone: 'rejected' },
}

function PlanStatus({ status }) {
  const detail = statusDetails[status] || statusDetails.pending
  return <span className={`plan-status plan-status-${detail.tone}`}><i />{detail.label}</span>
}

function WorkloadSummary({ assignments, members }) {
  const counts = members.map((member) => ({ ...member, count: assignments.filter((assignment) => assignment.assignedTo === member.id).length }))
  const maximum = Math.max(...counts.map((member) => member.count), 1)
  return <section className="panel workload-summary"><div className="plan-section-heading"><div><p className="eyebrow">A fairer week</p><h2>Workload distribution</h2></div><Icon name="users" size={18} /></div><div className="workload-list">{counts.map((member) => <div className="workload-row" key={member.id}><div className="workload-person"><Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small /><strong>{member.name}</strong></div><div className="workload-bar"><span style={{ width: `${(member.count / maximum) * 100}%` }} /></div><b>{member.count} {member.count === 1 ? 'chore' : 'chores'}</b></div>)}</div><p className="workload-note">Assignments are suggestions only. Review the rationale and approve the plan when it feels right for everyone.</p></section>
}

function AssignmentRow({ assignment, members, availability, editing, onChange }) {
  const member = getMember(assignment.assignedTo, members)
  const originalMember = getMember(assignment.originalAssignedTo || assignment.assignedTo, members)
  const availabilityStatus = getAvailabilityStatus(availability, assignment.assignedTo, assignment.dueDate)
  const conflict = availabilityStatus === 'unavailable'
  const availabilityText = availabilityStatus === 'available' ? `${member.name} is available on ${formatCalendarDate(assignment.dueDate)}` : availabilityStatus === 'unavailable' ? `${member.name} is unavailable on ${formatCalendarDate(assignment.dueDate)}` : `No availability set for ${member.name} on ${formatCalendarDate(assignment.dueDate)}`
  const manualChanges = []
  if (assignment.originalAssignedTo && assignment.originalAssignedTo !== assignment.assignedTo) manualChanges.push(`roommate ${originalMember.name} → ${member.name}`)
  if (assignment.originalDueDate && assignment.originalDueDate !== assignment.dueDate) manualChanges.push(`date ${formatCalendarDate(assignment.originalDueDate)} → ${formatCalendarDate(assignment.dueDate)}`)
  return <div className={`plan-assignment-row ${assignment.manuallyModified ? 'plan-assignment-manual' : ''} ${conflict ? 'plan-assignment-conflict' : ''}`}><div className="plan-assignment-main"><span className="plan-assignment-icon"><Icon name={conflict ? 'bell' : 'check'} size={16} /></span><div><strong>{assignment.title}</strong><small className="plan-ai-reasoning"><b>AI reasoning</b>{assignment.explanation}</small><em className={`plan-availability-note plan-availability-${availabilityStatus}`}><Icon name={conflict ? 'bell' : availabilityStatus === 'available' ? 'check' : 'more'} size={12} />{availabilityText}{conflict && ' · Potential conflict'}</em>{assignment.manuallyModified && <em className="manual-note">Manual change{manualChanges.length ? `: ${manualChanges.join(' · ')}` : ''}</em>}</div></div>{editing ? <div className="plan-edit-fields"><label><span>Assigned to</span><select value={assignment.assignedTo} onChange={(event) => onChange(assignment.id, 'assignedTo', event.target.value)}>{members.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><label><span>Due date</span><input type="date" value={assignment.dueDate} onChange={(event) => onChange(assignment.id, 'dueDate', event.target.value)} /></label></div> : <div className="plan-assignment-meta"><span><Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />{member.name}</span><strong>{formatCalendarDate(assignment.dueDate)}</strong></div>}<div className="plan-assignment-facts"><span className={`difficulty-label difficulty-label-${assignment.difficulty}`}><i />{assignment.difficulty}</span><span>{assignment.estimatedEffort}</span></div></div>
}

function DecisionModal({ mode, reason, error, onReasonChange, onCancel, onConfirm }) {
  const approving = mode === 'approve'
  return <div className="modal-layer plan-decision-layer"><button type="button" className="modal-scrim" onClick={onCancel} aria-label="Cancel plan decision" /><section className="plan-decision-modal" role="dialog" aria-modal="true" aria-labelledby="plan-decision-title"><span className={`decision-icon decision-icon-${approving ? 'approve' : 'reject'}`}><Icon name={approving ? 'check' : 'bell'} size={22} /></span><p className="eyebrow">Human approval checkpoint</p><h2 id="plan-decision-title">{approving ? 'Approve this chore plan?' : 'Reject this chore plan?'}</h2><p>{approving ? 'This confirms the draft for the selected week. The plan will be marked approved for the household.' : 'Tell the household what should change before a new plan is prepared.'}</p>{!approving && <label className="reject-reason"><span>Reason for rejecting <b>*</b></span><textarea value={reason} onChange={(event) => onReasonChange(event.target.value)} placeholder="e.g. Move the kitchen task away from Maya’s unavailable day." rows="3" />{error && <small className="decision-error" role="alert">{error}</small>}</label>}<div className="form-actions"><button type="button" className="outline-button" onClick={onCancel}>Cancel</button><button type="button" className={approving ? 'primary-button' : 'danger-button'} onClick={onConfirm}>{approving ? 'Approve plan' : 'Reject plan'} <Icon name={approving ? 'check' : 'bell'} size={15} /></button></div></section></div>
}

function GenerationNotice({ generation, onGenerate }) {
  if (!generation || generation.running) return null
  if (generation.missing?.length) {
    const historyOnly = generation.missing.every((item) => /previous assignment history/i.test(item))
    return <div className="plan-needs-input panel" role="status"><p className="eyebrow">Roomie needs a little more information</p><ul>{generation.missing.map((item) => <li key={item}>{item}</li>)}</ul>{historyOnly && <button type="button" className="primary-button" onClick={() => onGenerate(true)}>This household has no chore history yet — generate anyway <Icon name="sparkle" size={15} /></button>}</div>
  }
  if (generation.message) return <div className="plan-needs-input panel plan-needs-input-error" role="alert"><p className="eyebrow">The AI planner could not create a draft</p><p>{generation.message}</p></div>
  return null
}

export default function AIPlanReview({ plan, onPlanChange, household, availability, live = null }) {
  const generating = Boolean(live?.generation?.running)
  const canReview = !live || live.isAdmin
  const headerAction = live ? { label: generating ? 'Generating draft…' : 'Generate new draft', icon: 'sparkle', disabled: generating } : undefined
  const onHeaderAction = live ? () => live.onGeneratePlan(false) : undefined
  const [editing, setEditing] = useState(false)
  const [draftAssignments, setDraftAssignments] = useState(plan.assignments)
  const [decisionMode, setDecisionMode] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [rejectionError, setRejectionError] = useState('')

  useEffect(() => { setDraftAssignments(plan.assignments) }, [plan.assignments])
  useEffect(() => { if (plan.status !== 'pending') setEditing(false) }, [plan.status])

  if (live && !plan.id) {
    return <div className="ai-plan-page"><PageHeader eyebrow="Thoughtful planning" title="AI Plan Review" description="Roomie drafts a fair weekly plan from your chores, availability, and preferences. Nothing changes until an owner or admin approves it." action={headerAction} onAction={onHeaderAction} /><GenerationNotice generation={live.generation} onGenerate={live.onGeneratePlan} /><div className="placeholder-card"><span className="placeholder-icon"><Icon name="sparkle" size={27} /></span><h2>{generating ? 'Roomie is drafting your plan…' : 'No plan yet'}</h2><p>Before generating, make sure every roommate has added availability and at least one chore preference.</p><div className="placeholder-actions"><button className="primary-button" disabled={generating} onClick={() => live.onGeneratePlan(false)}>{generating ? 'Generating…' : 'Generate a draft plan'} <Icon name="sparkle" size={15} /></button></div></div></div>
  }
  const isDraft = plan.status === 'pending'
  const isEditing = editing && isDraft
  const assignments = isEditing ? draftAssignments : plan.assignments
  const conflictCount = assignments.filter((assignment) => getAvailabilityStatus(availability, assignment.assignedTo, assignment.dueDate) === 'unavailable').length
  const updateAssignment = (assignmentId, field, value) => setDraftAssignments((current) => current.map((assignment) => assignment.id === assignmentId ? { ...assignment, [field]: value, manuallyModified: true } : assignment))
  const saveEdits = () => { if (!isDraft) return; onPlanChange({ ...plan, assignments: draftAssignments, rejectionReason: '' }); setEditing(false) }
  const cancelEdits = () => { setDraftAssignments(plan.assignments); setEditing(false) }
  const openDecision = (mode) => { if (!isDraft || mode === 'approve' && conflictCount > 0) return; setDecisionMode(mode); setRejectionReason(''); setRejectionError('') }
  const confirmDecision = () => {
    if (!isDraft) { setDecisionMode(null); return }
    if (decisionMode === 'reject' && !rejectionReason.trim()) { setRejectionError('Add a reason so the next plan can improve.'); return }
    if (decisionMode === 'approve' && conflictCount > 0) { setDecisionMode(null); return }
    if (decisionMode === 'approve') onPlanChange({ ...plan, status: 'approved', rejectionReason: '' })
    else onPlanChange({ ...plan, status: 'rejected', rejectionReason: rejectionReason.trim() })
    setDecisionMode(null)
  }
  const createNewDraft = () => { if (live) { live.onGeneratePlan(false); return } const revision = (plan.revision || 1) + 1; const assignments = plan.assignments.map((assignment) => ({ ...assignment, originalAssignedTo: assignment.assignedTo, originalDueDate: assignment.dueDate, manuallyModified: false })); onPlanChange({ ...plan, id: `${plan.id}-r${revision}`, revision, status: 'pending', rejectionReason: '', assignments }); setEditing(false); setDecisionMode(null) }

  return <div className="ai-plan-page"><PageHeader eyebrow="Thoughtful planning" title="AI Plan Review" description={live ? 'Review the AI’s draft before it becomes a household decision.' : 'Review a demonstration plan before it becomes a household decision.'} action={headerAction} onAction={onHeaderAction} />{live && <GenerationNotice generation={live.generation} onGenerate={live.onGeneratePlan} />}<section className="plan-hero"><div><div className="demo-badge"><Icon name="sparkle" size={13} /> {live ? `AI draft${plan.model ? ` · ${plan.model}` : ''}` : 'Demonstration data'}</div><div className="plan-title-row"><h2>Week of {formatCalendarDate(plan.weekStart)}</h2><PlanStatus status={plan.status} /></div><p>{formatWeekRange([plan.weekStart, plan.weekEnd])} · {plan.assignments.length} suggested chores</p></div><div className="plan-hero-art"><span /><span /><span /></div></section><div className="plan-safety-note"><Icon name="sparkle" size={17} /><span><strong>{plan.status === 'pending' ? 'Nothing changes yet.' : plan.status === 'approved' ? 'Approval recorded.' : 'Revisions require a new draft.'}</strong> {plan.status === 'pending' ? 'This is a draft proposal. Chore assignments will not be applied until a human approves the plan.' : plan.status === 'approved' ? 'This approved plan is locked. Create a new draft before making revisions.' : 'This rejected plan is locked. Create a new draft before making revisions.'}</span></div><div className="plan-review-layout"><section className="panel proposed-plan-panel"><div className="plan-section-heading"><div><p className="eyebrow">{isEditing ? 'Editing draft' : 'Suggested assignments'}</p><h2>Proposed weekly schedule</h2></div>{isEditing ? <div className="plan-edit-actions"><button type="button" className="text-button" onClick={cancelEdits}>Cancel</button><button type="button" className="primary-button" onClick={saveEdits}>Save changes <Icon name="check" size={15} /></button></div> : isDraft && <button type="button" className="outline-button plan-edit-button" onClick={() => setEditing(true)}>Edit plan <Icon name="arrow" size={14} /></button>}</div><div className="plan-assignment-list">{assignments.map((assignment) => <AssignmentRow key={assignment.id} assignment={assignment} members={household.members} availability={availability} editing={isEditing} onChange={updateAssignment} />)}</div>{conflictCount > 0 && <div className="plan-conflict-banner"><Icon name="bell" size={16} /><span><strong>{conflictCount} potential {conflictCount === 1 ? 'conflict' : 'conflicts'} flagged.</strong> Review unavailable dates before approving.</span></div>}</section><WorkloadSummary assignments={assignments} members={household.members} /></div><section className="plan-approval-bar panel"><div><p className="eyebrow">Human approval checkpoint</p><h2>{plan.status === 'approved' ? 'This plan is approved.' : plan.status === 'rejected' ? 'This plan was rejected.' : conflictCount > 0 ? 'Resolve conflicts before approval.' : 'What should happen next?'}</h2><p>{plan.status === 'approved' ? (live ? 'Its assignments are now on the chore board.' : 'The approved draft is ready for the future chore scheduling workflow.') : plan.status === 'rejected' ? `Reason: ${plan.rejectionReason}` : conflictCount > 0 ? 'Move conflicting assignments to available dates or roommates before approving this draft.' : 'Review the suggested assignments, make edits if needed, then approve or reject the draft.'}</p></div><div className="plan-approval-actions">{isDraft && <button type="button" className="outline-button" onClick={() => setEditing(true)}>Edit plan</button>}{isDraft && !canReview && <span className="approved-lock">Only the household owner or an admin can approve or reject</span>}{isDraft && canReview && <button type="button" className="danger-button" onClick={() => openDecision('reject')}>Reject plan</button>}{isDraft && canReview && <button type="button" className="primary-button" disabled={conflictCount > 0} title={conflictCount > 0 ? 'Resolve availability conflicts first' : 'Approve plan'} onClick={() => openDecision('approve')}>Approve plan <Icon name="check" size={15} /></button>}{!isDraft && <button type="button" className="primary-button" onClick={createNewDraft} disabled={generating}>{generating ? 'Generating…' : 'Create new draft'} <Icon name="plus" size={15} /></button>}{plan.status === 'approved' && <span className="approved-lock"><Icon name="check" size={15} />Approval recorded</span>}</div></section>{decisionMode && <DecisionModal mode={decisionMode} reason={rejectionReason} error={rejectionError} onReasonChange={(value) => { setRejectionReason(value); setRejectionError('') }} onCancel={() => setDecisionMode(null)} onConfirm={confirmDecision} />}</div>
}
