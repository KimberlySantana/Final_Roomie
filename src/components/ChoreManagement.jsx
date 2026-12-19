import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './Shared'
import { formatDueDate, getChoreSets, getHouseholdMetrics, getMember, isOverdue } from '../data/mockData'

const filterOptions = [
  { id: 'all', label: 'All chores' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'completed', label: 'Completed' },
]

const frequencyOptions = ['one-time', 'daily', 'weekly', 'biweekly', 'monthly']
const difficultyOptions = ['easy', 'medium', 'hard']

function createEmptyForm(members, asOfDate) {
  return { title: '', description: '', dueDate: asOfDate, frequency: 'one-time', difficulty: 'easy', estimatedEffort: '', assignedTo: members[0]?.id || '' }
}

function formFromChore(chore) {
  return { title: chore.title, description: chore.description || '', dueDate: chore.dueDate, frequency: chore.frequency || 'one-time', difficulty: chore.difficulty || 'easy', estimatedEffort: chore.estimatedEffort || '', assignedTo: chore.assignedTo }
}

function titleCase(value) {
  return value.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function getFilterCount(filter, chores, asOfDate) {
  if (filter === 'all') return chores.length
  if (filter === 'upcoming') return chores.filter((chore) => !chore.completed && !isOverdue(chore, asOfDate)).length
  if (filter === 'overdue') return chores.filter((chore) => isOverdue(chore, asOfDate)).length
  return chores.filter((chore) => chore.completed).length
}

function ChoreListItem({ chore, members, asOfDate, selected, onSelect }) {
  const member = getMember(chore.assignedTo, members)
  const overdue = isOverdue(chore, asOfDate)
  const status = chore.completed ? 'Complete' : overdue ? 'Overdue' : 'Open'
  return <button type="button" className={`management-chore-row ${selected ? 'management-chore-row-selected' : ''} ${overdue ? 'management-chore-row-overdue' : ''}`} onClick={onSelect}><span className={`chore-icon chore-icon-${chore.tone}`}><Icon name={chore.icon} size={18} /></span><span className="management-chore-copy"><strong>{chore.title}</strong><small><Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />{member.name}<i />Due {formatDueDate(chore.dueDate, asOfDate)}</small></span><span className={`status-pill status-${status.toLowerCase()}`}>{status}</span><Icon name="chevron" size={17} /></button>
}

function ChoreDetails({ chore, members, asOfDate, onEdit, onToggleComplete, onDelete }) {
  const member = getMember(chore.assignedTo, members)
  const overdue = isOverdue(chore, asOfDate)
  const status = chore.completed ? 'Complete' : overdue ? 'Overdue' : 'Open'
  return <section className="chore-details-panel panel"><div className="detail-header"><div className={`detail-icon chore-icon-${chore.tone}`}><Icon name={chore.icon} size={22} /></div><div><span className={`status-pill status-${status.toLowerCase()}`}>{status}</span><h2>{chore.title}</h2></div><button type="button" className="icon-button" onClick={onEdit} aria-label={`Edit ${chore.title}`}><Icon name="more" size={20} /></button></div><p className="detail-description">{chore.description || 'No description added yet.'}</p><div className="detail-grid"><div><dt>Assigned to</dt><dd><Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />{member.name}</dd></div><div><dt>Due date</dt><dd><Icon name="calendar" size={16} />{formatDueDate(chore.dueDate, asOfDate)}</dd></div><div><dt>Frequency</dt><dd>{titleCase(chore.frequency || 'one-time')}</dd></div><div><dt>Estimated effort</dt><dd>{chore.estimatedEffort || 'Not set'}</dd></div><div><dt>Difficulty</dt><dd><span className={`difficulty-dot difficulty-${chore.difficulty}`} />{titleCase(chore.difficulty || 'easy')}</dd></div><div><dt>Completion</dt><dd>{chore.completed ? 'Completed this week' : overdue ? 'Past due' : 'Not completed'}</dd></div></div><div className="detail-actions"><button type="button" className="primary-button" onClick={() => onToggleComplete(chore.id)}>{chore.completed ? 'Mark as open' : 'Mark as complete'} <Icon name="check" size={16} /></button><button type="button" className="outline-button" onClick={onEdit}>Edit chore <Icon name="arrow" size={15} /></button><button type="button" className="danger-button" onClick={() => onDelete(chore)}><Icon name="trash" size={15} />Delete chore</button></div></section>
}

function DeleteConfirmation({ chore, onCancel, onConfirm }) {
  return <div className="modal-layer confirmation-layer"><button type="button" className="modal-scrim" onClick={onCancel} aria-label="Cancel deleting chore" /><section className="delete-confirmation" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title"><span className="delete-dialog-icon"><Icon name="trash" size={22} /></span><p className="eyebrow eyebrow-overdue">Remove from household plan</p><h2 id="delete-dialog-title">Delete “{chore.title}”?</h2><p>This will remove the chore and its completion history from the shared list. This action cannot be undone.</p><div className="form-actions"><button type="button" className="outline-button" onClick={onCancel}>Cancel</button><button type="button" className="danger-button" onClick={onConfirm}><Icon name="trash" size={15} />Delete chore</button></div></section></div>
}

function ChoreForm({ initialValues, members, editing, onCancel, onSave }) {
  const [form, setForm] = useState(initialValues)
  const [errors, setErrors] = useState({})
  const updateField = (field, value) => { setForm((current) => ({ ...current, [field]: value })); setErrors((current) => ({ ...current, [field]: '' })) }
  const handleSubmit = (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (!form.title.trim()) nextErrors.title = 'Add a chore name.'
    if (!form.dueDate) nextErrors.dueDate = 'Choose a due date.'
    if (!form.assignedTo) nextErrors.assignedTo = 'Assign this chore to a roommate.'
    if (!form.estimatedEffort.trim()) nextErrors.estimatedEffort = 'Add an estimated effort.'
    if (Object.keys(nextErrors).length) { setErrors(nextErrors); return }
    onSave({ ...form, title: form.title.trim(), description: form.description.trim(), estimatedEffort: form.estimatedEffort.trim() })
  }
  return <div className="modal-layer"><button type="button" className="modal-scrim" onClick={onCancel} aria-label="Close chore form" /><form className="chore-form" onSubmit={handleSubmit}><div className="form-header"><div><p className="eyebrow">{editing ? 'Update the plan' : 'Add to the household plan'}</p><h2>{editing ? 'Edit chore' : 'Add a chore'}</h2></div><button type="button" className="icon-button" onClick={onCancel} aria-label="Close form"><Icon name="close" /></button></div><div className="form-grid"><label className="form-field form-field-wide"><span>Chore name <b>*</b></span><input value={form.title} onChange={(event) => updateField('title', event.target.value)} placeholder="e.g. Take out recycling" />{errors.title && <small className="field-error">{errors.title}</small>}</label><label className="form-field form-field-wide"><span>Description</span><textarea value={form.description} onChange={(event) => updateField('description', event.target.value)} placeholder="What does this task include?" rows="3" /></label><label className="form-field"><span>Due date <b>*</b></span><input type="date" value={form.dueDate} onChange={(event) => updateField('dueDate', event.target.value)} />{errors.dueDate && <small className="field-error">{errors.dueDate}</small>}</label><label className="form-field"><span>Assigned roommate <b>*</b></span><select value={form.assignedTo} onChange={(event) => updateField('assignedTo', event.target.value)}><option value="">Choose roommate</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select>{errors.assignedTo && <small className="field-error">{errors.assignedTo}</small>}</label><label className="form-field"><span>Frequency</span><select value={form.frequency} onChange={(event) => updateField('frequency', event.target.value)}>{frequencyOptions.map((option) => <option key={option} value={option}>{titleCase(option)}</option>)}</select></label><label className="form-field"><span>Estimated effort <b>*</b></span><input value={form.estimatedEffort} onChange={(event) => updateField('estimatedEffort', event.target.value)} placeholder="e.g. 20 min" />{errors.estimatedEffort && <small className="field-error">{errors.estimatedEffort}</small>}</label><label className="form-field"><span>Difficulty</span><select value={form.difficulty} onChange={(event) => updateField('difficulty', event.target.value)}>{difficultyOptions.map((option) => <option key={option} value={option}>{titleCase(option)}</option>)}</select></label></div><div className="form-actions"><button type="button" className="outline-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Save chore <Icon name="check" size={16} /></button></div></form></div>
}

export default function ChoreManagement({ chores, onChoresChange, household, asOfDate }) {
  const [activeFilter, setActiveFilter] = useState('all')
  const [selectedChoreId, setSelectedChoreId] = useState(chores[0]?.id || null)
  const [formMode, setFormMode] = useState(null)
  const [deleteCandidate, setDeleteCandidate] = useState(null)
  const metrics = getHouseholdMetrics(chores)
  const { upcoming, overdue } = getChoreSets(chores, asOfDate)
  const filterCounts = { all: chores.length, upcoming: upcoming.filter((chore) => !chore.completed).length, overdue: overdue.length, completed: chores.filter((chore) => chore.completed).length }
  const visibleChores = chores.filter((chore) => {
    if (activeFilter === 'upcoming') return !chore.completed && !isOverdue(chore, asOfDate)
    if (activeFilter === 'overdue') return isOverdue(chore, asOfDate)
    if (activeFilter === 'completed') return chore.completed
    return true
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  const selectedChore = chores.find((chore) => chore.id === selectedChoreId) || visibleChores[0]

  useEffect(() => { if (!visibleChores.some((chore) => chore.id === selectedChoreId)) setSelectedChoreId(visibleChores[0]?.id || null) }, [activeFilter, chores, selectedChoreId])

  const saveChore = (values) => {
    if (formMode?.editingId) onChoresChange((current) => current.map((chore) => chore.id === formMode.editingId ? { ...chore, ...values } : chore))
    else onChoresChange((current) => [...current, { ...values, id: `chore-${Date.now()}`, completed: false, tone: values.difficulty === 'hard' ? 'coral' : values.difficulty === 'medium' ? 'peach' : 'lilac', icon: values.frequency === 'daily' ? 'sparkle' : 'home' }])
    setFormMode(null)
  }
  const toggleComplete = (choreId) => onChoresChange((current) => current.map((chore) => chore.id === choreId ? { ...chore, completed: !chore.completed } : chore))
  const confirmDelete = () => { if (!deleteCandidate) return; onChoresChange((current) => current.filter((chore) => chore.id !== deleteCandidate.id)); setSelectedChoreId(null); setDeleteCandidate(null) }
  const openAdd = () => setFormMode({ editingId: null, values: createEmptyForm(household.members, asOfDate) })
  const openEdit = () => selectedChore && setFormMode({ editingId: selectedChore.id, values: formFromChore(selectedChore) })

  return <div className="chore-management-page"><PageHeader eyebrow={`${household.name} · ${chores.length} chores`} title="Chore management" description="Keep every shared task clear, fair, and easy to follow." action={{ label: 'Add a chore', icon: 'plus' }} onAction={openAdd} /><section className="chore-kpis"><div><strong>{metrics.assigned}</strong><span>Total chores</span></div><div><strong>{filterCounts.upcoming}</strong><span>Upcoming</span></div><div><strong>{filterCounts.overdue}</strong><span>Overdue</span></div><div><strong>{metrics.completed}</strong><span>Completed</span></div></section><div className="chore-filter-bar"><div className="filter-tabs" role="tablist" aria-label="Filter chores">{filterOptions.map((filter) => <button type="button" role="tab" aria-selected={activeFilter === filter.id} className={activeFilter === filter.id ? 'filter-tab-active' : ''} key={filter.id} onClick={() => setActiveFilter(filter.id)}>{filter.label}<span>{filterCounts[filter.id]}</span></button>)}</div><span className="list-hint">Select a chore to see full details</span></div><div className="chore-management-layout"><section className="panel chore-list-panel"><div className="management-list-heading"><div><p className="eyebrow">{titleCase(activeFilter)}</p><h2>{visibleChores.length} {visibleChores.length === 1 ? 'chore' : 'chores'}</h2></div><Icon name="check" size={18} /></div>{visibleChores.length ? <div className="management-chore-list">{visibleChores.map((chore) => <ChoreListItem key={chore.id} chore={chore} members={household.members} asOfDate={asOfDate} selected={selectedChore?.id === chore.id} onSelect={() => setSelectedChoreId(chore.id)} />)}</div> : <div className="management-empty"><span className="placeholder-icon"><Icon name="check" size={23} /></span><strong>No chores here yet</strong><p>Try another filter or add a new chore to the household plan.</p></div>}</section>{selectedChore ? <ChoreDetails chore={selectedChore} members={household.members} asOfDate={asOfDate} onEdit={openEdit} onDelete={setDeleteCandidate} onToggleComplete={toggleComplete} /> : <section className="panel chore-details-panel detail-empty"><Icon name="check" size={28} /><h2>Select a chore</h2><p>Choose a chore from the list to view its details.</p></section>}</div>{formMode && <ChoreForm initialValues={formMode.values} members={household.members} editing={Boolean(formMode.editingId)} onCancel={() => setFormMode(null)} onSave={saveChore} />}{deleteCandidate && <DeleteConfirmation chore={deleteCandidate} onCancel={() => setDeleteCandidate(null)} onConfirm={confirmDelete} />}</div>
}

export { getFilterCount }
