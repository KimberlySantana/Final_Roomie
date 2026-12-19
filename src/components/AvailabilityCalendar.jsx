import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './Shared'
import { formatCalendarDate, formatCalendarDay, formatWeekRange, getAvailabilityStatus, getWeekDates, updateAvailability } from '../data/mockData'

const availabilityStatuses = [
  { id: 'available', label: 'Available', icon: 'check', tone: 'available' },
  { id: 'unavailable', label: 'Unavailable', icon: 'close', tone: 'unavailable' },
  { id: 'unspecified', label: 'Unspecified', icon: 'more', tone: 'unspecified' },
]

function statusLabel(status) {
  return availabilityStatuses.find((option) => option.id === status)?.label || 'Unspecified'
}

function AvailabilityCell({ member, date, status, selected, isToday, onSelect }) {
  return <button type="button" role="gridcell" className={`availability-cell availability-cell-${status} ${selected ? 'availability-cell-selected' : ''} ${isToday ? 'availability-cell-today' : ''}`} onClick={onSelect} aria-label={`${member.name}, ${formatCalendarDate(date)}: ${statusLabel(status)}`}><span className="availability-dot"><Icon name={status === 'available' ? 'check' : status === 'unavailable' ? 'close' : 'more'} size={12} /></span><small>{statusLabel(status)}</small></button>
}

function Legend() {
  return <div className="availability-legend" aria-label="Availability legend"><span><i className="legend-dot legend-dot-available" />Available</span><span><i className="legend-dot legend-dot-unavailable" />Unavailable</span><span><i className="legend-dot legend-dot-unspecified" />Unspecified</span></div>
}

function StatusChoice({ option, selected, disabled, onSelect }) {
  return <button type="button" className={`status-choice status-choice-${option.tone} ${selected ? 'status-choice-selected' : ''}`} onClick={onSelect} disabled={disabled}><span><Icon name={option.icon} size={15} /></span>{option.label}</button>
}

export default function AvailabilityCalendar({ household, availability, onAvailabilityChange, user, asOfDate, weekly = false }) {
  const [weekOffset, setWeekOffset] = useState(0)
  const [selectedDate, setSelectedDate] = useState(asOfDate)
  const [viewMemberId, setViewMemberId] = useState(user.id)
  const [draftAvailability, setDraftAvailability] = useState(availability)
  const [savedMessage, setSavedMessage] = useState('')
  const weekDates = getWeekDates(asOfDate, weekOffset)
  const viewMember = household.members.find((member) => member.id === viewMemberId) || household.members[0]
  const canEdit = viewMember.id === user.id
  const selectedStatus = getAvailabilityStatus(canEdit ? draftAvailability : availability, viewMember.id, selectedDate)
  const isDirty = JSON.stringify(draftAvailability) !== JSON.stringify(availability)

  useEffect(() => { if (!weekDates.includes(selectedDate)) setSelectedDate(weekDates[0]) }, [weekOffset, selectedDate])
  useEffect(() => { setDraftAvailability(availability) }, [availability])

  const selectDate = (date) => { setSelectedDate(date); setSavedMessage('') }
  const selectMember = (memberId) => { setViewMemberId(memberId); setSavedMessage('') }
  const chooseStatus = (status) => { if (!canEdit) return; setDraftAvailability((current) => updateAvailability(current, user.id, selectedDate, status)); setSavedMessage('') }
  const saveAvailability = () => { onAvailabilityChange(draftAvailability); setSavedMessage('Availability saved') }
  const cancelAvailability = () => { setDraftAvailability(availability); setSavedMessage('') }
  const goToToday = () => { setWeekOffset(0); setSelectedDate(asOfDate); setSavedMessage('') }

  return <div className="availability-page"><PageHeader eyebrow={`${household.name} · Weekly view`} title="Availability calendar" description="Coordinate real schedules so shared plans can flex with everyone." /><div className="calendar-toolbar"><button type="button" className="outline-button" onClick={goToToday}>Today</button><div className="week-navigation"><button type="button" className="icon-button" onClick={() => setWeekOffset((offset) => offset - 1)} aria-label="Previous week"><span className="chevron-left"><Icon name="chevron" size={17} /></span></button><strong>{formatWeekRange(weekDates)}</strong><button type="button" className="icon-button" onClick={() => setWeekOffset((offset) => offset + 1)} aria-label="Next week"><Icon name="chevron" size={17} /></button></div><Legend /></div><section className="panel availability-panel"><div className="availability-panel-heading"><div><p className="eyebrow">Household availability</p><h2>Who’s around this week?</h2></div><span>Click a date to view details</span></div><div className="availability-grid" role="grid" aria-label="Weekly household availability"><div className="availability-member-head">Roommate</div>{weekDates.map((date) => <button type="button" role="columnheader" className={`availability-day-header ${date === asOfDate ? 'is-today' : ''} ${date === selectedDate ? 'is-selected' : ''}`} key={date} onClick={() => selectDate(date)}><small>{formatCalendarDay(date)}</small><strong>{Number(date.slice(-2))}</strong>{date === asOfDate && <em>Today</em>}</button>)}{household.members.map((member) => <div className="availability-grid-row" key={member.id}><div className={`availability-member ${member.id === viewMember.id ? 'availability-member-selected' : ''}`}><button type="button" onClick={() => selectMember(member.id)}><Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small /><span><strong>{member.name}</strong><small>{member.id === user.id ? 'You' : member.role || 'Roommate'}</small></span></button></div>{weekDates.map((date) => { const status = member.id === user.id ? getAvailabilityStatus(draftAvailability, member.id, date) : getAvailabilityStatus(availability, member.id, date); return <AvailabilityCell key={`${member.id}-${date}`} member={member} date={date} status={status} selected={member.id === viewMember.id && date === selectedDate} isToday={date === asOfDate} onSelect={() => { selectMember(member.id); selectDate(date) }} /> })}</div>)}</div></section><section className="availability-editor panel"><div className="editor-member"><Avatar initials={viewMember.initials} color={viewMember.color} photoUrl={viewMember.photoUrl} /><div><p className="eyebrow">{canEdit ? 'Your availability' : `${viewMember.name}'s availability`}</p><h2>{formatCalendarDate(selectedDate)}</h2><span>{canEdit ? (weekly ? 'Choose a status for this day. It repeats every week (8 AM – 10 PM).' : 'Choose a status for this date.') : 'Viewing household member availability.'}</span></div></div><div className="status-choices">{availabilityStatuses.map((option) => <StatusChoice key={option.id} option={option} selected={selectedStatus === option.id} disabled={!canEdit} onSelect={() => chooseStatus(option.id)} />)}</div>{!canEdit && <p className="availability-note">Only the authenticated roommate can edit their availability. Select your row to make changes.</p>}<div className="availability-actions"><span className={savedMessage ? 'saved-message' : ''}>{savedMessage || (isDirty ? 'Unsaved changes' : 'Availability is up to date')}</span><div><button type="button" className="outline-button" onClick={cancelAvailability} disabled={!canEdit || !isDirty}>Cancel</button><button type="button" className="primary-button" onClick={saveAvailability} disabled={!canEdit || !isDirty}>Save changes <Icon name="check" size={15} /></button></div></div></section></div>
}
