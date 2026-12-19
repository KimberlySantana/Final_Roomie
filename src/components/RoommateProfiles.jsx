
import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './Shared'
import FairnessHistory from './FairnessHistory'
import CompletionHistory from './CompletionHistory'
import { completionRates } from '../data/accountability'
import { formatDueDate, getMemberChoreMetrics, getMember, isOverdue, normalizePreferences } from '../data/mockData'
import { PROFILE_PHOTO_MAX_BYTES, PROFILE_PHOTO_TYPES, validateProfilePhoto } from '../services/profilePhotos.js'

const preferenceOptions = [
  { id: 'preferred', label: 'Preferred', tone: 'purple' },
  { id: 'acceptable', label: 'Acceptable', tone: 'mint' },
  { id: 'disliked', label: 'Disliked', tone: 'peach' },
]

function getPreferenceForChore(preferences, choreId) {
  return preferenceOptions.find((option) => preferences[option.id]?.includes(choreId))?.id || null
}

function ProfileCard({ member, metrics, rate, selected, onSelect }) {
  const completionPercentage = rate?.rate ?? metrics.completionPercentage

  return (
    <button
      type="button"
      className={`profile-card ${selected ? 'profile-card-selected' : ''}`}
      onClick={onSelect}
    >
      <div className="profile-card-top">
        <Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} />
        <span className={`presence ${member.status === 'Out until 6pm' ? 'presence-away' : ''}`} />
      </div>
      <strong>{member.name}</strong>
      <small>{member.role || 'Roommate'}</small>
      <div className="profile-progress-label">
        <span>
          {rate
            ? `${rate.completed} of ${rate.due} due · 28 days`
            : `${metrics.completed.length} of ${metrics.assigned.length} complete`}
        </span>
        <b>{completionPercentage == null ? '—' : `${completionPercentage}%`}</b>
      </div>
      <span className="profile-progress">
        <span style={{ width: `${completionPercentage || 0}%` }} />
      </span>
    </button>
  )
}

function AssignmentRow({ chore, members, asOfDate }) {
  const member = getMember(chore.assignedTo, members)
  const overdue = isOverdue(chore, asOfDate)
  const status = chore.completed ? 'Complete' : overdue ? 'Overdue' : 'Upcoming'

  return (
    <div className="assignment-row">
      <span className={`chore-icon chore-icon-${chore.tone}`}>
        <Icon name={chore.icon} size={17} />
      </span>
      <div className="assignment-copy">
        <strong>{chore.title}</strong>
        <small>
          <Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />
          Assigned to {member.name}
        </small>
      </div>
      <span className="assignment-due">{formatDueDate(chore.dueDate, asOfDate)}</span>
      <span className={`status-pill status-${status === 'Upcoming' ? 'open' : status.toLowerCase()}`}>
        {status}
      </span>
    </div>
  )
}

function PreferenceRow({ chore, preference, onChange }) {
  return (
    <div className="preference-row">
      <div className="preference-chore">
        <span className={`chore-icon chore-icon-${chore.tone}`}>
          <Icon name={chore.icon} size={16} />
        </span>
        <div>
          <strong>{chore.title}</strong>
          <small>{chore.frequency === 'one-time' ? 'One-time' : chore.frequency}</small>
        </div>
      </div>
      <div className="preference-controls" role="group" aria-label={`Preference for ${chore.title}`}>
        {preferenceOptions.map((option) => (
          <button
            type="button"
            key={option.id}
            className={`preference-control preference-control-${option.tone} ${preference === option.id ? 'preference-control-active' : ''}`}
            onClick={() => onChange(chore.id, option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function SummaryCard({ label, value, tone, icon }) {
  return (
    <div className={`roommate-summary-card roommate-summary-card-${tone}`}>
      <span><Icon name={icon} size={17} /></span>
      <div>
        <strong>{value}</strong>
        <small>{label}</small>
      </div>
    </div>
  )
}

function ProfilePhotoControls({ member, onUpload, onRemove }) {
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const chooseFile = (event) => {
    const nextFile = event.target.files?.[0]
    if (!nextFile) return

    const validationError = validateProfilePhoto(nextFile)

    if (validationError) {
      setMessage(validationError)
      setFile(null)
      setPreviewUrl('')
      event.target.value = ''
      return
    }

    setMessage('')
    setFile(nextFile)
    setPreviewUrl(URL.createObjectURL(nextFile))
  }

  const cancelPreview = () => {
    setFile(null)
    setPreviewUrl('')
    setMessage('')
  }

  const savePhoto = async () => {
    if (!file) return

    setBusy(true)
    setMessage('')

    try {
      await onUpload(file)
      setFile(null)
      setPreviewUrl('')
      setMessage('Profile photo saved.')
    } catch (error) {
      setMessage(error.message || 'Could not upload your photo. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const deletePhoto = async () => {
    setBusy(true)
    setMessage('')

    try {
      await onRemove()
      setMessage('Profile photo removed.')
    } catch (error) {
      setMessage(error.message || 'Could not remove your photo. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="profile-photo-controls">
      <Avatar
        initials={member.initials}
        color={member.color}
        photoUrl={previewUrl || member.photoUrl}
      />
      <div className="profile-photo-copy">
        <strong>Your profile photo</strong>
        <span>JPEG, PNG, or WebP · up to {PROFILE_PHOTO_MAX_BYTES / 1024 / 1024} MB</span>
      </div>

      <label className="outline-button profile-photo-choose">
        {file ? 'Choose another' : member.photoUrl ? 'Change photo' : 'Upload photo'}
        <input
          type="file"
          accept={PROFILE_PHOTO_TYPES.join(',')}
          onChange={chooseFile}
          disabled={busy}
        />
      </label>

      {file && (
        <>
          <button type="button" className="primary-button" onClick={savePhoto} disabled={busy}>
            {busy ? 'Saving…' : 'Save photo'}
          </button>
          <button type="button" className="outline-button" onClick={cancelPreview} disabled={busy}>
            Cancel
          </button>
        </>
      )}

      {!file && member.photoUrl && (
        <button type="button" className="outline-button" onClick={deletePhoto} disabled={busy}>
          {busy ? 'Removing…' : 'Remove'}
        </button>
      )}

      {message && (
        <p
          className={`profile-photo-message${/could not|choose/i.test(message) ? ' profile-photo-message-error' : ''}`}
          role={/could not|choose/i.test(message) ? 'alert' : 'status'}
        >
          {message}
        </p>
      )}
    </div>
  )
}

export default function RoommateProfiles({
  household,
  chores,
  preferenceChores = null,
  editableMemberId = null,
  preferences,
  onPreferencesChange,
  onUploadProfilePhoto,
  onRemoveProfilePhoto,
  asOfDate,
  fairness = null,
  historyStart,
  completionEvents = [],
  accountabilityChores = chores,
}) {
  const preferenceList = preferenceChores || chores
  const [selectedMemberId, setSelectedMemberId] = useState(household.members[0]?.id || null)
  const [draftPreferences, setDraftPreferences] = useState(() =>
    normalizePreferences(preferences[household.members[0]?.id])
  )
  const [savedMessage, setSavedMessage] = useState('')

  const selectedMember =
    household.members.find((member) => member.id === selectedMemberId) || household.members[0]

  const metrics = getMemberChoreMetrics(selectedMember.id, chores, asOfDate)
  const rates = completionRates(household.members, accountabilityChores, asOfDate)
  const selectedRate = rates.find((rate) => rate.id === selectedMember.id)

  const savedPreferences = normalizePreferences(preferences[selectedMember.id])
  const activeAssignments = metrics.assigned.filter(
    (chore) => !chore.completed && !['skipped', 'released'].includes(chore.status)
  )

  useEffect(() => {
    setDraftPreferences(normalizePreferences(preferences[selectedMemberId]))
    setSavedMessage('')
  }, [selectedMemberId, preferences])

  const updatePreference = (choreId, category) => {
    if (editableMemberId && editableMemberId !== selectedMemberId) return

    setDraftPreferences((current) => {
      const next = normalizePreferences(current)
      Object.keys(next).forEach((key) => {
        next[key] = next[key].filter((id) => id !== choreId)
      })
      next[category].push(choreId)
      return next
    })

    setSavedMessage('')
  }

  const savePreferences = () => {
    onPreferencesChange((current) => ({
      ...current,
      [selectedMember.id]: normalizePreferences(draftPreferences),
    }))
    setSavedMessage('Preferences saved')
  }

  const cancelPreferences = () => {
    setDraftPreferences(savedPreferences)
    setSavedMessage('')
  }

  const canEditPreferences = !editableMemberId || editableMemberId === selectedMember.id
  const hasChanges =
    canEditPreferences && JSON.stringify(draftPreferences) !== JSON.stringify(savedPreferences)

  return (
    <div className="roommate-profiles-page">
      <PageHeader
        eyebrow={`${household.name} · ${household.members.length} roommates`}
        title="Roommate profiles"
        description="Get to know the household rhythm and make chore preferences clear."
      />

      <section className="profile-cards" aria-label="Household members">
        {household.members.map((member) => (
          <ProfileCard
            key={member.id}
            member={member}
            metrics={getMemberChoreMetrics(member.id, chores, asOfDate)}
            rate={rates.find((rate) => rate.id === member.id)}
            selected={selectedMember.id === member.id}
            onSelect={() => setSelectedMemberId(member.id)}
          />
        ))}
      </section>

      <div className="roommate-detail-layout">
        <section className="panel roommate-profile-detail">
          <div className="profile-detail-header">
            <Avatar
              initials={selectedMember.initials}
              color={selectedMember.color}
              photoUrl={selectedMember.photoUrl}
            />
            <div>
              <p className="eyebrow">Individual profile</p>
              <h2>{selectedMember.name}</h2>
              <span>{selectedMember.role || 'Roommate'} · {selectedMember.status || 'Household member'}</span>
            </div>
            <span className="profile-detail-percent">
              {selectedRate?.rate == null
                ? `${metrics.completionPercentage}%`
                : `${selectedRate.rate}%`}
              <small>{selectedRate ? '28-day completion' : 'complete'}</small>
            </span>
          </div>

          {editableMemberId === selectedMember.id && onUploadProfilePhoto && onRemoveProfilePhoto && (
            <ProfilePhotoControls
              key={selectedMember.id}
              member={selectedMember}
              onUpload={onUploadProfilePhoto}
              onRemove={onRemoveProfilePhoto}
            />
          )}

          <div className="roommate-summary-cards">
            <SummaryCard label="Completed" value={metrics.completed.length} tone="mint" icon="check" />
            <SummaryCard label="Upcoming" value={metrics.upcoming.length} tone="purple" icon="calendar" />
            <SummaryCard label="Overdue" value={metrics.overdue.length} tone="peach" icon="bell" />
          </div>

          <div className="profile-section">
            <div className="profile-section-heading">
              <div>
                <p className="eyebrow">On the schedule</p>
                <h3>Current assignments</h3>
              </div>
              <span>{activeAssignments.length}</span>
            </div>

            {activeAssignments.length ? (
              <div className="assignment-list">
                {activeAssignments.map((chore) => (
                  <AssignmentRow
                    key={chore.id}
                    chore={chore}
                    members={household.members}
                    asOfDate={asOfDate}
                  />
                ))}
              </div>
            ) : (
              <p className="profile-empty">No active assignments right now.</p>
            )}
          </div>

          <div className="profile-section history-section">
            <div className="profile-section-heading">
              <div>
                <p className="eyebrow">A look back</p>
                <h3>Completion history</h3>
              </div>
              <span>{metrics.completed.length}</span>
            </div>

            {metrics.completed.length ? (
              <div className="assignment-list">
                {metrics.completed.map((chore) => (
                  <AssignmentRow
                    key={chore.id}
                    chore={chore}
                    members={household.members}
                    asOfDate={asOfDate}
                  />
                ))}
              </div>
            ) : (
              <p className="profile-empty">No completed assignments yet.</p>
            )}
          </div>

          <CompletionHistory
            events={completionEvents}
            members={household.members}
            memberId={selectedMember.id}
          />

          {fairness && (
            <FairnessHistory
              members={household.members}
              fairness={fairness}
              startDate={historyStart}
              endDate={asOfDate}
              selectedId={selectedMember.id}
            />
          )}
        </section>

        <section className="panel preferences-panel">
          <div className="preferences-heading">
            <div>
              <p className="eyebrow">Make the plan feel fair</p>
              <h2>Chore preferences</h2>
              <p>
                Tell the household what {selectedMember.name} enjoys, can handle, or would rather skip.
              </p>
            </div>
            <span className="preference-sparkle">
              <Icon name="sparkle" size={19} />
            </span>
          </div>

          <div className="preference-legend">
            {preferenceOptions.map((option) => (
              <span key={option.id} className={`legend-${option.tone}`}>
                <i />
                {option.label}
              </span>
            ))}
          </div>

          <div className="preference-list">
            {preferenceList.length === 0 && (
              <p className="profile-empty">Add chores first, then mark which ones you prefer.</p>
            )}

            {preferenceList.map((chore) => (
              <PreferenceRow
                key={chore.id}
                chore={chore}
                preference={getPreferenceForChore(draftPreferences, chore.id)}
                onChange={updatePreference}
              />
            ))}
          </div>

          <div className="preference-actions">
            <span className={savedMessage ? 'saved-message' : ''}>
              {!canEditPreferences
                ? `Only ${selectedMember.name} can change these preferences`
                : savedMessage || (hasChanges ? 'Unsaved changes' : 'Preferences are up to date')}
            </span>

            <div>
              <button
                type="button"
                className="outline-button"
                onClick={cancelPreferences}
                disabled={!hasChanges}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={savePreferences}
                disabled={!hasChanges}
              >
                Save preferences <Icon name="check" size={15} />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
