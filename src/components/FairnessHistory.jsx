import { formatCalendarDate } from '../data/mockData'
import { Avatar } from './Shared'

export default function FairnessHistory({ members, fairness, startDate, endDate, selectedId = null }) {
  if (!fairness) return null
  const visible = selectedId ? members.filter((member) => member.id === selectedId) : members
  return <section className="panel fairness-history">
    <p className="eyebrow">A look back</p><h2>Workload history</h2>
    <p className="workload-note">Due dates from {formatCalendarDate(startDate)} to {formatCalendarDate(endDate)}. Assigned totals include completed chores and previous assignments before reassignment.</p>
    {visible.map((member) => {
      const history = fairness[member.id]
      if (!history) return null
      return <details className="fairness-member" key={member.id}>
        <summary><Avatar initials={member.initials} color={member.color} small /><strong>{member.name}</strong><span>{history.minutes} min · {history.completed}/{history.assigned} complete</span></summary>
        <p>{history.completedMinutes} min completed · {history.hard} difficult · {history.avoided} marked avoid</p>
        {history.entries.length ? <ul>{history.entries.map((entry) => <li key={entry.id}>
          <strong>{entry.title}</strong> · {formatCalendarDate(entry.date)} · {entry.minutes} min · {entry.difficulty || 'Difficulty unknown'}{entry.estimatedDifficulty ? ' (current label)' : ''} · {entry.status}{entry.reassigned ? ' (reassigned)' : ''}{entry.preference === 'avoid' ? entry.estimatedPreference ? ' · currently marked avoid' : ' · marked avoid' : ''}
        </li>)}</ul> : <p>No assignments in this period.</p>}
      </details>
    })}
    <p className="workload-note">When older assignments lack snapshots, current difficulty and preferences are used if available.</p>
  </section>
}
