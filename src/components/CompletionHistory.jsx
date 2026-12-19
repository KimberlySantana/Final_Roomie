import { completionLabel } from '../data/accountability'

export default function CompletionHistory({ events, members, memberId = null, limit = 12 }) {
  const visible = events.filter((event) => event.event_type === 'completed' || memberId)
    .filter((event) => !memberId || event.assignee_id === memberId).slice(0, limit)
  const name = (id) => members.find((member) => member.id === id)?.name || 'Roommate not recorded'
  return <section className="profile-section history-section completion-history">
    <div className="profile-section-heading"><div><p className="eyebrow">A look back</p><h3>Completion history</h3></div></div>
    {visible.length ? <div className="assignment-list">{visible.map((event) =>
      <div className="assignment-row" key={event.id}><div className="assignment-copy"><strong>{event.chore_name}</strong>
        <small>{event.event_type === 'reopened' ? 'Reopened' : 'Completed'} by {name(event.actor_id)} · {completionLabel(event.occurred_at)}</small></div>
        <span className={`status-pill status-${event.event_type === 'completed' ? 'complete' : 'open'}`}>{event.event_type === 'completed' ? 'Completed' : 'Reopened'}</span>
      </div>)}</div> : <p className="profile-empty">No completion activity recorded yet.</p>}
  </section>
}
