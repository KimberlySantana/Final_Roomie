import { useEffect, useState } from 'react'
import { Avatar, Icon } from './Shared'

export default function PlanVoting({ plan, members, userId, onVote, saving }) {
  const votes = plan.votes || []
  const own = votes.find((vote) => vote.voter_id === userId)
  const [choice, setChoice] = useState(own?.vote || '')
  const [feedback, setFeedback] = useState(own?.feedback || '')
  useEffect(() => {
    setChoice(own?.vote || '')
    setFeedback(own?.feedback || '')
  }, [plan.id, plan.revision, own?.vote, own?.feedback])
  const activeVotes = members.filter((member) => votes.some((vote) => vote.voter_id === member.id))
  const open = plan.status === 'pending'
  const dirty = choice !== (own?.vote || '') || feedback !== (own?.feedback || '')

  return <section className="panel voting-panel" aria-labelledby="voting-title">
    <div className="plan-section-heading"><div><p className="eyebrow">Weekly household vote</p><h2 id="voting-title">Roommate feedback</h2></div><Icon name="users" size={18} /></div>
    <p className="voting-progress" role="status">{activeVotes.length} of {members.length} roommates voted</p>
    <div className="workload-bar" aria-hidden="true"><span style={{ width: `${members.length ? activeVotes.length / members.length * 100 : 0}%` }} /></div>
    <div className="voting-members">{members.map((member) => {
      const vote = votes.find((item) => item.voter_id === member.id)
      return <div className="voting-member" key={member.id}><Avatar initials={member.initials} color={member.color} small />
        <div><strong>{member.name}{member.id === userId ? ' (you)' : ''}</strong>{vote?.feedback && <p>{vote.feedback}</p>}</div>
        <span>{vote ? vote.vote === 'approve' ? 'Approves' : 'Requests changes' : 'Awaiting vote'}</span></div>
    })}</div>
    {open && members.some((member) => member.id === userId) && <form className="vote-form" onSubmit={(event) => { event.preventDefault(); if (choice && dirty && !saving) onVote(plan, choice, feedback.trim()) }}>
      <fieldset disabled={saving}><legend>Your vote</legend><div className="vote-options">{[['approve', 'Approve draft'], ['request_changes', 'Request changes']].map(([value, label]) =>
        <button type="button" key={value} className={`outline-button ${choice === value ? 'vote-selected' : ''}`} aria-pressed={choice === value} onClick={() => setChoice(value)}>{label}</button>)}</div>
        <label><span>Feedback (optional)</span><textarea rows="2" maxLength={1000} value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Share a concern or suggestion" /></label>
        <button type="submit" className="primary-button" disabled={!choice || !dirty || saving}>{own ? 'Update vote' : 'Save vote'}</button>
      </fieldset>
    </form>}
    <p className="workload-note">Votes are advisory. Editing the draft resets votes. An owner or admin must still approve the final plan.</p>
  </section>
}
