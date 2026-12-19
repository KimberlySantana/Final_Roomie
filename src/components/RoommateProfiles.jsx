import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './Shared'
import FairnessHistory from './FairnessHistory'
import CompletionHistory from './CompletionHistory'
import { completionRates } from '../data/accountability'
import { formatDueDate, getMemberChoreMetrics, getMember, isOverdue, normalizePreferences } from '../data/mockData'

const preferenceOptions = [
  { id: 'preferred', label: 'Preferred', tone: 'purple' },
  { id: 'acceptable', label: 'Acceptable', tone: 'mint' },
  { id: 'disliked', label: 'Disliked', tone: 'peach' },
]

function getPreferenceForChore(preferences, choreId) {
  return preferenceOptions.find((option) => preferences[option.id]?.includes(choreId))?.id || null
}

function ProfileCard({ member, rate, selected, onSelect }) {
  return <button type="button" className={`profile-card ${selected ? 'profile-card-selected' : ''}`} onClick={onSelect}><div className="profile-card-top"><Avatar initials={member.initials} color={member.color} /><span className={`presence ${member.status === 'Out until 6pm' ? 'presence-away' : ''}`} /></div><strong>{member.name}</strong><small>{member.role || 'Roommate'}</small><div className="profile-progress-label"><span>{rate.completed} of {rate.due} due · 28 days</span><b>{rate.rate == null ? '—' : `${rate.rate}%`}</b></div><span className="profile-progress"><span style={{ width: `${rate.rate || 0}%` }} /></span></button>
}

function AssignmentRow({ chore, members, asOfDate }) {
  const member = getMember(chore.assignedTo, members)
  const overdue = isOverdue(chore, asOfDate)
  const status = chore.completed ? 'Complete' : overdue ? 'Overdue' : 'Upcoming'
  return <div className="assignment-row"><span className={`chore-icon chore-icon-${chore.tone}`}><Icon name={chore.icon} size={17} /></span><div className="assignment-copy"><strong>{chore.title}</strong><small>Assigned to {member.name}</small></div><span className="assignment-due">{formatDueDate(chore.dueDate, asOfDate)}</span><span className={`status-pill status-${status === 'Upcoming' ? 'open' : status.toLowerCase()}`}>{status}</span></div>
}

function PreferenceRow({ chore, preference, onChange }) {
  return <div className="preference-row"><div className="preference-chore"><span className={`chore-icon chore-icon-${chore.tone}`}><Icon name={chore.icon} size={16} /></span><div><strong>{chore.title}</strong><small>{chore.frequency === 'one-time' ? 'One-time' : chore.frequency}</small></div></div><div className="preference-controls" role="group" aria-label={`Preference for ${chore.title}`}>{preferenceOptions.map((option) => <button type="button" key={option.id} className={`preference-control preference-control-${option.tone} ${preference === option.id ? 'preference-control-active' : ''}`} onClick={() => onChange(chore.id, option.id)}>{option.label}</button>)}</div></div>
}

function SummaryCard({ label, value, tone, icon }) {
  return <div className={`roommate-summary-card roommate-summary-card-${tone}`}><span><Icon name={icon} size={17} /></span><div><strong>{value}</strong><small>{label}</small></div></div>
}

export default function RoommateProfiles({ household, chores, preferenceChores = null, editableMemberId = null, preferences, onPreferencesChange, asOfDate, fairness = null, historyStart, completionEvents = [], accountabilityChores = chores }) {
  const preferenceList = preferenceChores || chores
  const [selectedMemberId, setSelectedMemberId] = useState(household.members[0]?.id || null)
  const [draftPreferences, setDraftPreferences] = useState(() => normalizePreferences(preferences[household.members[0]?.id]))
  const [savedMessage, setSavedMessage] = useState('')
  const selectedMember = household.members.find((member) => member.id === selectedMemberId) || household.members[0]
  const metrics = getMemberChoreMetrics(selectedMember.id, chores, asOfDate)
  const rates = completionRates(household.members, accountabilityChores, asOfDate)
  const selectedRate = rates.find((rate) => rate.id === selectedMember.id)
  const savedPreferences = normalizePreferences(preferences[selectedMember.id])
  const activeAssignments = metrics.assigned.filter((chore) => !chore.completed && !['skipped', 'released'].includes(chore.status))

  useEffect(() => { setDraftPreferences(normalizePreferences(preferences[selectedMemberId])); setSavedMessage('') }, [selectedMemberId, preferences])

  const updatePreference = (choreId, category) => {
    if (editableMemberId && editableMemberId !== selectedMemberId) return
    setDraftPreferences((current) => {
      const next = normalizePreferences(current)
      Object.keys(next).forEach((key) => { next[key] = next[key].filter((id) => id !== choreId) })
      next[category].push(choreId)
      return next
    })
    setSavedMessage('')
  }
  const savePreferences = () => { onPreferencesChange((current) => ({ ...current, [selectedMember.id]: normalizePreferences(draftPreferences) })); setSavedMessage('Preferences saved') }
  const cancelPreferences = () => { setDraftPreferences(savedPreferences); setSavedMessage('') }
  const canEditPreferences = !editableMemberId || editableMemberId === selectedMember.id
  const hasChanges = canEditPreferences && JSON.stringify(draftPreferences) !== JSON.stringify(savedPreferences)

  return <div className="roommate-profiles-page"><PageHeader eyebrow={`${household.name} · ${household.members.length} roommates`} title="Roommate profiles" description="Get to know the household rhythm and make chore preferences clear." /><section className="profile-cards" aria-label="Household members">{household.members.map((member) => <ProfileCard key={member.id} member={member} rate={rates.find((rate) => rate.id === member.id)} selected={selectedMember.id === member.id} onSelect={() => setSelectedMemberId(member.id)} />)}</section><div className="roommate-detail-layout"><section className="panel roommate-profile-detail"><div className="profile-detail-header"><Avatar initials={selectedMember.initials} color={selectedMember.color} /><div><p className="eyebrow">Individual profile</p><h2>{selectedMember.name}</h2><span>{selectedMember.role || 'Roommate'} · {selectedMember.status || 'Household member'}</span></div><span className="profile-detail-percent">{selectedRate.rate == null ? '—' : `${selectedRate.rate}%`}<small>28-day completion</small></span></div><div className="roommate-summary-cards"><SummaryCard label="Completed" value={metrics.completed.length} tone="mint" icon="check" /><SummaryCard label="Upcoming" value={metrics.upcoming.length} tone="purple" icon="calendar" /><SummaryCard label="Overdue" value={metrics.overdue.length} tone="peach" icon="bell" /></div><div className="profile-section"><div className="profile-section-heading"><div><p className="eyebrow">On the schedule</p><h3>Current assignments</h3></div><span>{activeAssignments.length}</span></div>{activeAssignments.length ? <div className="assignment-list">{activeAssignments.map((chore) => <AssignmentRow key={chore.id} chore={chore} members={household.members} asOfDate={asOfDate} />)}</div> : <p className="profile-empty">No active assignments right now.</p>}</div><CompletionHistory events={completionEvents} members={household.members} memberId={selectedMember.id} />{fairness && <FairnessHistory members={household.members} fairness={fairness} startDate={historyStart} endDate={asOfDate} selectedId={selectedMember.id} />}</section><section className="panel preferences-panel"><div className="preferences-heading"><div><p className="eyebrow">Make the plan feel fair</p><h2>Chore preferences</h2><p>Tell the household what {selectedMember.name} enjoys, can handle, or would rather skip.</p></div><span className="preference-sparkle"><Icon name="sparkle" size={19} /></span></div><div className="preference-legend">{preferenceOptions.map((option) => <span key={option.id} className={`legend-${option.tone}`}><i />{option.label}</span>)}</div><div className="preference-list">{preferenceList.length === 0 && <p className="profile-empty">Add chores first, then mark which ones you prefer.</p>}{preferenceList.map((chore) => <PreferenceRow key={chore.id} chore={chore} preference={getPreferenceForChore(draftPreferences, chore.id)} onChange={updatePreference} />)}</div><div className="preference-actions"><span className={savedMessage ? 'saved-message' : ''}>{!canEditPreferences ? `Only ${selectedMember.name} can change these preferences` : savedMessage || (hasChanges ? 'Unsaved changes' : 'Preferences are up to date')}</span><div><button type="button" className="outline-button" onClick={cancelPreferences} disabled={!hasChanges}>Cancel</button><button type="button" className="primary-button" onClick={savePreferences} disabled={!hasChanges}>Save preferences <Icon name="check" size={15} /></button></div></div></section></div></div>
}
