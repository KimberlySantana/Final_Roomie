
import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './components/Shared'
import { navItems, Sidebar, TopBar } from './components/Navigation'
import ChoreManagement from './components/ChoreManagement'
import RoommateProfiles from './components/RoommateProfiles'
import AvailabilityCalendar from './components/AvailabilityCalendar'
import AIPlanReview from './components/AIPlanReview'
import Notifications from './components/Notifications'
import EmailApproval from './components/EmailApproval'
import ChoreReminders from './components/ChoreReminders'
import CompletionHistory from './components/CompletionHistory'
import { completionRateLabel, completionRates, demoCompletionEvents } from './data/accountability'
import { planningRationale } from '../supabase/functions/generate-chore-plan/planningInsights.js'
import {
  createMockAiPlan,
  createMockNotifications,
  formatDueDate,
  getAvailabilityStatus,
  getChoreSets,
  getHouseholdMetrics,
  getMember,
  getWeekDates,
  isOverdue,
  mockAsOfDate,
  mockAvailability,
  mockChores,
  mockHousehold,
  mockPreferences,
  mockUser
} from './data/mockData'
import './App.css'

const apartmentPhoto = `${import.meta.env.BASE_URL}images/roomie-apartment.jpg`

function ChoreRow({ chore, members, asOfDate, onNavigate }) {
  const member = getMember(chore.assignedTo, members)
  const overdue = isOverdue(chore, asOfDate)
  const status = !chore.assignedTo
    ? 'Unassigned'
    : chore.completed
      ? 'Complete'
      : overdue
        ? 'Overdue'
        : 'Open'

  return <button
    className={`chore-row ${chore.completed ? 'chore-row-complete' : ''} ${overdue ? 'chore-row-overdue' : ''}`}
    onClick={() => onNavigate('chores')}
  >
    <span className={`chore-icon chore-icon-${chore.tone}`}>
      <Icon name={chore.icon} size={18} />
    </span>
    <span className="chore-details">
      <strong>{chore.title}</strong>
      <span className="chore-row-meta">
        <span className="chore-assignee">
          <span className="row-avatar">
            <Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />
          </span>
          <span>{member.name}</span>
        </span>
        <span className="chore-due-date">
          <Icon name="calendar" size={12} />
          <span>Due {formatDueDate(chore.dueDate, asOfDate)}</span>
        </span>
      </span>
    </span>
    <span className={`status-pill status-${status.toLowerCase()}`}>{status}</span>
    <Icon name="chevron" size={17} />
  </button>
}

function HouseholdInfo({ household }) {
  return <section className="household-strip" aria-label="Household information">
    <div className="household-summary">
      <span className="household-icon"><Icon name="home" size={19} /></span>
      <div>
        <p className="eyebrow">Household</p>
        <h2>{household.name}</h2>
        <span>{household.members.length} roommates</span>
      </div>
    </div>
    <div className="member-summary">
      <p className="eyebrow">Members</p>
      <div className="member-stack">
        {household.members.map((member) =>
          <Avatar key={member.id} initials={member.initials} color={member.color} photoUrl={member.photoUrl} />
        )}
      </div>
      <span>{household.members.map((member) => member.name).join(' · ')}</span>
    </div>
    {household.inviteCode && <div className="invite-summary">
      <p className="eyebrow">Invite roommates</p>
      <strong className="invite-code">{household.inviteCode}</strong>
      <span>Share this code so roommates can join</span>
    </div>}
  </section>
}

function WeeklyProgress({ metrics }) {
  return <section className="panel progress-panel">
    <div className="panel-heading">
      <div>
        <p className="eyebrow">This week</p>
        <h2>Weekly progress</h2>
      </div>
      <span className="progress-percentage">{metrics.completionPercentage}%</span>
    </div>
    <div className="progress-copy">
      <strong>{metrics.completed} completed</strong>
      <span>{metrics.remaining} remaining</span>
    </div>
    <div className="progress-track" role="progressbar"
      aria-valuenow={metrics.completionPercentage}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label={`${metrics.completionPercentage}% of chores completed`}
      aria-valuetext={`${metrics.completed} of ${metrics.assigned} chores complete`}
    >
      <span style={{ width: `${metrics.completionPercentage}%` }} />
    </div>
    <div className="progress-stats">
      <div><strong>{metrics.assigned}</strong><small>Assigned</small></div>
      <div><strong>{metrics.completed}</strong><small>Completed</small></div>
      <div><strong>{metrics.remaining}</strong><small>Remaining</small></div>
    </div>
  </section>
}

function OverdueChores({ chores, members, asOfDate, onNavigate }) {
  return <section className="panel overdue-panel">
    <div className="panel-heading">
      <div>
        <p className="eyebrow eyebrow-overdue">Needs attention</p>
        <h2>Overdue chores</h2>
      </div>
      <span className="overdue-count">{chores.length}</span>
    </div>
    {chores.length
      ? <div className="chore-list">
          {chores.map((chore) =>
            <ChoreRow key={chore.id} chore={chore} members={members} asOfDate={asOfDate} onNavigate={onNavigate} />
          )}
        </div>
      : <p className="empty-state">Nothing overdue. Nice work, household.</p>}
  </section>
}

function RoommateCompletionSummary({ summaries }) {
  return <section className="panel roommate-summary-panel">
    <div className="panel-heading">
      <div>
        <p className="eyebrow">Shared effort</p>
        <h2>Roommate completion</h2>
      </div>
      <Icon name="users" size={18} />
    </div>
    <p className="workload-note">
      Assigned chores due in the last 28 days, through today. Skipped chores are excluded.
    </p>
    <div className="summary-table">
      <div className="summary-row summary-head">
        <span>Roommate</span>
        <span>Due</span>
        <span>Complete</span>
        <span>Rate</span>
      </div>
      {summaries.map((member) => {
        const due = member.due ?? member.assignedChores ?? 0
        const completed = member.completed ?? member.completedChores ?? 0
        const rate = member.rate

        return <div className="summary-row" key={member.id}>
          <span className="summary-person">
            <Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} />
            <strong>{member.name}</strong>
          </span>
          <span>{due}</span>
          <span>{completed}</span>
          <span className="summary-progress">
            <span className="completion-meter">
              <span style={{ width: `${rate ?? 0}%` }} />
            </span>
            <strong>{completionRateLabel(rate)}</strong>
          </span>
        </div>
      })}
    </div>
  </section>
}

function ScheduleDay({ date, members, availability }) {
  const day = new Date(`${date}T12:00:00`)
  const away = members.filter((member) =>
    getAvailabilityStatus(availability, member.id, date) === 'unavailable'
  )
  const unknown = members.filter((member) =>
    getAvailabilityStatus(availability, member.id, date) === 'unspecified'
  )
  const availabilityState = away.length
    ? 'unavailable'
    : unknown.length
      ? 'unspecified'
      : 'available'

  const title = away.length === 0 && unknown.length === 0
    ? 'Everyone’s available'
    : away.length
      ? `${away.map((member) => member.name).join(', ')} ${away.length === 1 ? 'is' : 'are'} unavailable`
      : 'Availability not set for everyone'

  const detail = away.length === 0 && unknown.length === 0
    ? 'A great day for a reset and shared chores.'
    : unknown.length
      ? `No availability yet for ${unknown.map((member) => member.name).join(', ')}.`
      : 'Plan shared chores around their schedule.'

  return <div className={`schedule-card schedule-card-upcoming schedule-card-${availabilityState}`}>
    <div className="schedule-date">
      <span>{day.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}</span>
      <strong>{day.getDate()}</strong>
      <small>{day.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</small>
    </div>
    <div>
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
    <span className={`schedule-dot schedule-dot-${availabilityState}`} aria-hidden="true" />
  </div>
}

function DashboardAISuggestions({ plan, members, asOfDate, onNavigate }) {
  const hasPlan = Boolean(plan?.id)
  const assignments = hasPlan && Array.isArray(plan.assignments)
    ? plan.assignments.slice(0, 2)
    : []
  const status = plan?.status || 'pending'
  const statusLabel = !hasPlan
    ? 'No draft yet'
    : status === 'approved'
      ? 'Approved'
      : status === 'rejected'
        ? 'Rejected draft'
        : 'Draft · review required'

  const title = !hasPlan
    ? 'AI chore suggestions'
    : status === 'approved'
      ? 'Approved plan preview'
      : status === 'rejected'
        ? 'Rejected draft preview'
        : 'Suggested assignments'

  const description = !hasPlan
    ? 'Generate a draft in AI Plan Review to see suggestions for your household.'
    : status === 'approved'
      ? 'A quick look at assignments from the approved plan.'
      : status === 'rejected'
        ? 'This draft was rejected. Open Plan Review to create or review another draft.'
        : 'A few proposed chores from the current household draft.'

  return <section className="schedule-ai-callout ai-suggestion-callout" aria-label="AI plan suggestions">
    <div className="ai-suggestion-header">
      <span className="review-icon"><Icon name="sparkle" size={17} /></span>
      <div className="ai-suggestion-heading">
        <div className="ai-suggestion-label-row">
          <p className="eyebrow">AI suggestions</p>
          <span className={`ai-suggestion-status ai-suggestion-status-${hasPlan ? status : 'empty'}`}>
            {statusLabel}
          </span>
        </div>
        <strong>{title}</strong>
        <p className="ai-suggestion-description">{description}</p>
      </div>
    </div>
    {assignments.length > 0 && <div className="ai-suggestion-list">
      {assignments.map((assignment) => {
        const member = getMember(assignment.assignedTo, members)
        const rationale = planningRationale(assignment.explanation)
        return <article className="ai-suggestion-row" key={assignment.id}>
          <strong>{assignment.title}</strong>
          {assignment.description && <p>{assignment.description}</p>}
          <div className="ai-suggestion-meta">
            <Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />
            <span>{member.name}</span>
            {assignment.dueDate && <>
              <i />
              <span>Due {formatDueDate(assignment.dueDate, asOfDate)}</span>
            </>}
          </div>
          {rationale.text && <small><b>{rationale.source}</b> {rationale.text}</small>}
        </article>
      })}
    </div>}
    {status === 'pending' && hasPlan &&
      <p className="ai-approval-note">
        Draft only. Assignments change only after a household owner or admin approves the plan.
      </p>}
    {status === 'approved' && hasPlan &&
      <p className="ai-approval-note">This plan has been approved through AI Plan Review.</p>}
    <button type="button" className="text-button ai-suggestion-action" onClick={() => onNavigate('ai-plan')}>
      {hasPlan ? 'Review full AI plan' : 'Open AI Plan Review'} <Icon name="arrow" size={14} />
    </button>
  </section>
}

function nextDates(asOfDate, count) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(`${asOfDate}T12:00:00`)
    date.setDate(date.getDate() + index + 1)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })
}

function SharedSchedule({ onNavigate, members, availability, asOfDate, plan }) {
  return <section className="panel schedule-panel">
    <div className="panel-heading">
      <div>
        <p className="eyebrow">Coming up</p>
        <h2>Shared schedule</h2>
      </div>
      <button className="icon-button" onClick={() => onNavigate('availability')} aria-label="View full calendar">
        <Icon name="arrow" size={18} />
      </button>
    </div>
    {nextDates(asOfDate, 2).map((date) =>
      <ScheduleDay key={date} date={date} members={members} availability={availability} />
    )}
    <button className="outline-button" onClick={() => onNavigate('availability')}>
      Open availability calendar <Icon name="arrow" size={15} />
    </button>
    <DashboardAISuggestions plan={plan} members={members} asOfDate={asOfDate} onNavigate={onNavigate} />
  </section>
}

function greetingFor(hour) {
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

function Dashboard({ onNavigate, user, household, chores, availability, asOfDate, live, plan, completionEvents }) {
  const week = getWeekDates(asOfDate)
  const metrics = getHouseholdMetrics(
    chores.filter((chore) =>
      chore.assignedTo && chore.dueDate >= week[0] && chore.dueDate <= week[6]
    )
  )
  const { upcoming, overdue } = getChoreSets(chores, asOfDate)
  const summaries = completionRates(household.members, live?.accountabilityChores || chores, asOfDate)
  const nextDeadline = upcoming.find((chore) => !chore.completed) || upcoming[0]

  return <div className="dashboard-page" style={{ '--apartment-photo': `url("${apartmentPhoto}")` }}>
    <PageHeader
      eyebrow={new Date(`${asOfDate}T12:00:00`).toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
      })}
      title={`${live ? greetingFor(new Date().getHours()) : 'Good morning'}, ${user.name}`}
      description={`Here’s what’s happening around ${household.name} today.`}
      action={{ label: 'Add a chore', icon: 'plus' }}
      onAction={() => onNavigate('chores')}
    />

    <section className="welcome-card" aria-label="Household overview">
      <div className="welcome-content">
        <div className="welcome-kicker">
          <span className="mini-sparkle"><Icon name="sparkle" size={13} /></span>
          Your household at a glance
        </div>
        <h2>Small routines,<br /><em>shared together.</em></h2>
        <p>
          {metrics.assigned
            ? 'Everyone’s showing up this week. Keep the good rhythm going.'
            : 'Add your first chores, then let Roomie draft a fair plan.'}
        </p>
        <button className="light-button" onClick={() => onNavigate('chores')}>
          View chore board <Icon name="arrow" size={15} />
        </button>
      </div>
      <div className="welcome-art" aria-hidden="true">
        <img src={apartmentPhoto} alt="" draggable="false" />
      </div>
    </section>

    <HouseholdInfo household={household} />

    <section className="stat-grid" aria-label="Household stats">
      <div className="stat-card">
        <span className="stat-icon stat-icon-lilac"><Icon name="check" size={19} /></span>
        <div>
          <p>Chores completed</p>
          <strong>{metrics.completed} / {metrics.assigned}</strong>
          <span className="stat-detail">{metrics.completionPercentage}% this week</span>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon stat-icon-peach"><Icon name="calendar" size={19} /></span>
        <div>
          <p>Next deadline</p>
          <strong>{nextDeadline ? formatDueDate(nextDeadline.dueDate, asOfDate) : 'Clear'}</strong>
          <span className="stat-detail">{nextDeadline?.title || 'No open chores'}</span>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon stat-icon-mint"><Icon name="users" size={19} /></span>
        <div>
          <p>Household pulse</p>
          <strong>{household.members.length} roommates</strong>
          <span className="stat-detail">{metrics.remaining} chores remaining</span>
        </div>
      </div>
    </section>

    <div className="content-grid">
      <section className="panel chore-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Keep things moving</p>
            <h2>Upcoming chores</h2>
          </div>
          <button className="text-button" onClick={() => onNavigate('chores')}>
            See all <Icon name="arrow" size={15} />
          </button>
        </div>
        {upcoming.length
          ? <div className="chore-list">
              {upcoming.map((chore) =>
                <ChoreRow key={chore.id} chore={chore} members={household.members} asOfDate={asOfDate} onNavigate={onNavigate} />
              )}
            </div>
          : <p className="empty-state">No upcoming chores yet. Add one from the Chores page.</p>}
      </section>
      <div className="dashboard-side-stack">
        <WeeklyProgress metrics={metrics} />
        <OverdueChores chores={overdue} members={household.members} asOfDate={asOfDate} onNavigate={onNavigate} />
      </div>
    </div>

    <section className="panel dashboard-completion-history">
      <CompletionHistory events={completionEvents} members={household.members} />
    </section>

    <div className="content-grid bottom-grid">
      <RoommateCompletionSummary summaries={summaries} />
      <SharedSchedule
        onNavigate={onNavigate}
        members={household.members}
        availability={availability}
        asOfDate={asOfDate}
        plan={plan}
      />
    </div>
  </div>
}

const placeholderContent = {
  chores: {
    eyebrow: 'Shared responsibilities',
    title: 'Chore board',
    description: 'Keep the home running smoothly with a plan everyone can see.',
    icon: 'check',
    titleCard: 'Your chore board is ready to grow',
    body: 'This space will bring assignments, due dates, and completion history into one calm, shared view.'
  },
  roommates: {
    eyebrow: 'Your household',
    title: 'Roommates',
    description: 'See who’s home, check in, and keep household details up to date.',
    icon: 'users',
    titleCard: 'Your household crew',
    body: 'Invite roommates, set preferences, and make sure everyone has a voice in the plan.'
  },
  availability: {
    eyebrow: 'Plan around real life',
    title: 'Availability calendar',
    description: 'Coordinate busy schedules and find the best time for shared tasks.',
    icon: 'calendar',
    titleCard: 'A clearer view of the week',
    body: 'Calendar availability and shared events will live here, so plans can flex with everyone’s real schedule.'
  },
  'ai-plan': {
    eyebrow: 'Thoughtful planning',
    title: 'AI Plan Review',
    description: 'Get a second set of eyes on your chore plan before the week begins.',
    icon: 'sparkle',
    titleCard: 'Your next fair plan is close',
    body: 'Roomie will look at preferences, availability, and past assignments to help your household find a balanced rhythm.'
  },
  notifications: {
    eyebrow: 'Stay in the loop',
    title: 'Notifications',
    description: 'A quiet place for reminders, check-ins, and household updates.',
    icon: 'bell',
    titleCard: 'You’re all caught up',
    body: 'New chore reminders and household updates will appear here as your Roomie space gets moving.'
  }
}

function PlaceholderPage({ page, onNavigate }) {
  const content = placeholderContent[page]
  return <div className="placeholder-page">
    <PageHeader eyebrow={content.eyebrow} title={content.title} description={content.description} />
    <div className="placeholder-card">
      <span className="placeholder-icon"><Icon name={content.icon} size={27} /></span>
      <h2>{content.titleCard}</h2>
      <p>{content.body}</p>
      <div className="placeholder-actions">
        <button className="primary-button" onClick={() => onNavigate('dashboard')}>Back to dashboard</button>
        <button className="text-button" onClick={() => onNavigate('dashboard')}>
          Explore the overview <Icon name="arrow" size={15} />
        </button>
      </div>
    </div>
  </div>
}

function readStoredIds(key) {
  if (!key) return new Set()
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || '[]'))
  } catch {
    return new Set()
  }
}

function StatusBanner({ status, onDismiss, demoExit }) {
  if (demoExit) return <div className="live-status live-status-demo">
    <Icon name="sparkle" size={15} />
    <span><strong>Demo mode.</strong> You’re exploring sample data; nothing is saved.</span>
    <button className="text-button" onClick={demoExit}>
      Sign in to your household <Icon name="arrow" size={14} />
    </button>
  </div>

  if (!status) return null

  return <div className={`live-status live-status-${status.tone}`} role={status.tone === 'error' ? 'alert' : 'status'}>
    <Icon name={status.tone === 'error' ? 'bell' : 'check'} size={15} />
    <span>{status.text}</span>
    {status.tone !== 'saving' &&
      <button type="button" className="icon-button" onClick={onDismiss} aria-label="Dismiss message">
        <Icon name="close" size={14} />
      </button>}
  </div>
}

// In demo mode App keeps everything in memory. In live mode (the `live` prop
// from Root.jsx) each change is also handed to Supabase and the data props are
// reloaded from the database afterwards.
function App({
  user = mockUser,
  household = mockHousehold,
  chores = mockChores,
  preferences = mockPreferences,
  availability = mockAvailability,
  plan = null,
  notifications = null,
  asOfDate = mockAsOfDate,
  live = null,
  demoExit = null
}) {
  const getPageFromHash = () => {
    const hash = window.location.hash.slice(1)
    return navItems.some((item) => item.id === hash) ? hash : 'dashboard'
  }

  const buildNotifications = live?.buildNotifications || createMockNotifications
  const [activePage, setActivePage] = useState(getPageFromHash)
  const [menuOpen, setMenuOpen] = useState(false)
  const [choreData, setChoreData] = useState(chores)
  const [demoEvents, setDemoEvents] = useState(() => demoCompletionEvents(chores))
  const [reminderFocus, setReminderFocus] = useState('')
  const [preferenceData, setPreferenceData] = useState(preferences)
  const [availabilityData, setAvailabilityData] = useState(availability)
  const [aiPlanData, setAiPlanData] = useState(() =>
    plan || createMockAiPlan({ chores, household, preferences, availability, asOfDate })
  )
  const [notificationData, setNotificationData] = useState(() =>
    notifications || buildNotifications({ chores, household, asOfDate, plan })
  )

  const unreadNotificationCount = notificationData.filter((notification) => !notification.read).length

  useEffect(() => { setChoreData(chores) }, [chores])
  useEffect(() => { setPreferenceData(preferences) }, [preferences])
  useEffect(() => { setAvailabilityData(availability) }, [availability])
  useEffect(() => { if (plan) setAiPlanData(plan) }, [plan])

  useEffect(() => {
    if (notifications) {
      setNotificationData(notifications)
      return
    }

    setNotificationData((current) => {
      const stored = readStoredIds(live?.notificationStorageKey)
      const readState = new Map(current.map((notification) => [notification.id, notification.read]))
      return buildNotifications({ chores: choreData, household, asOfDate, plan: aiPlanData }).map((notification) => ({
        ...notification,
        read: stored.has(notification.id) ||
          (readState.has(notification.id) ? readState.get(notification.id) : notification.read)
      }))
    })
  }, [choreData, household, asOfDate, notifications, aiPlanData, live?.notificationStorageKey])

  useEffect(() => {
    if (live) return

    setAiPlanData((current) => {
      let changed = false
      const nextAssignments = current.assignments
        .filter((assignment) => choreData.some((chore) => chore.id === assignment.choreId))
        .map((assignment) => {
          const source = choreData.find((chore) => chore.id === assignment.choreId)
          const next = {
            ...assignment,
            title: source.title,
            description: source.description,
            difficulty: source.difficulty,
            estimatedEffort: source.estimatedEffort
          }
          if (
            assignment.title !== next.title ||
            assignment.description !== next.description ||
            assignment.difficulty !== next.difficulty ||
            assignment.estimatedEffort !== next.estimatedEffort
          ) changed = true
          return next
        })

      if (nextAssignments.length !== current.assignments.length) changed = true
      return changed ? { ...current, assignments: nextAssignments } : current
    })
  }, [choreData, live])

  useEffect(() => {
    const handleHashChange = () => setActivePage(getPageFromHash())
    window.addEventListener('hashchange', handleHashChange)
    if (!window.location.hash) window.history.replaceState({}, '', '#dashboard')
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const navigate = (page) => {
    window.location.hash = page
    setActivePage(page)
    setMenuOpen(false)
  }

  // Wrap a state setter so live mode also saves the change.
  const persisted = (setter, current, save) => (update) => {
    const next = typeof update === 'function' ? update(current) : update
    setter(next)
    if (save) save(current, next)
  }

  const persistChores = persisted(setChoreData, choreData, live?.onChoresChange)

  const updateChores = (update) => {
    const next = typeof update === 'function' ? update(choreData) : update

    if (!live) {
      const changes = next.flatMap((chore) => {
        const before = choreData.find((item) => item.id === chore.id)
        if (!before || before.completed === chore.completed || !chore.assignedTo) return []

        return [{
          id: `${chore.id}-${Date.now()}-${chore.completed}`,
          assignment_id: chore.id,
          chore_id: chore.choreId || chore.id,
          chore_name: chore.title,
          assignee_id: chore.assignedTo,
          actor_id: user.id,
          event_type: chore.completed ? 'completed' : 'reopened',
          occurred_at: new Date().toISOString()
        }]
      })

      if (changes.length) setDemoEvents((current) => [...changes, ...current])
    }

    persistChores(next)
  }

  const completionEvents = live
    ? live.accountabilityAvailable
      ? live.completionEvents
      : demoCompletionEvents(choreData)
    : demoEvents

  const prepareReminder = live?.accountabilityAvailable
    ? (id) => {
        setReminderFocus(id)
        navigate('notifications')
      }
    : null

  const updatePreferences = persisted(setPreferenceData, preferenceData, live?.onPreferencesChange)
  const updateAvailability = persisted(setAvailabilityData, availabilityData, live?.onAvailabilityChange)
  const persistPlan = persisted(setAiPlanData, aiPlanData, live?.onPlanChange)

  const updatePlan = (next) => {
    if (!live && aiPlanData.status !== 'approved' && next.status === 'approved') {
      updateChores((current) => current.map((chore) => {
        const assignment = next.assignments.find((item) =>
          item.choreId === chore.id && item.requiresAvailability
        )
        return chore.assignmentMode === 'ai' && !chore.assignedTo && assignment
          ? { ...chore, assignedTo: assignment.assignedTo, dueDate: assignment.dueDate }
          : chore
      }))
    }
    persistPlan(next)
  }

  const hasPendingAi = choreData.some((chore) => chore.assignmentMode === 'ai' && !chore.assignedTo)

  const generateDemoPlan = () => {
    const revision = (aiPlanData.revision || 1) + 1
    const draft = createMockAiPlan({
      chores: choreData,
      household,
      preferences: preferenceData,
      availability: availabilityData,
      asOfDate
    })
    updatePlan({ ...draft, id: `demo-ai-plan-r${revision}`, revision })
  }

  const updateNotifications = persisted(
    setNotificationData,
    notificationData,
    live?.notificationStorageKey
      ? (_previous, next) => {
          const stored = readStoredIds(live.notificationStorageKey)
          next.filter((notification) => notification.read).forEach((notification) => stored.add(notification.id))
          localStorage.setItem(live.notificationStorageKey, JSON.stringify([...stored]))
        }
      : null
  )

  return <div className="app-frame">
    <Sidebar
      activePage={activePage}
      onNavigate={navigate}
      open={menuOpen}
      onClose={() => setMenuOpen(false)}
      household={household}
      currentUser={user}
      unreadCount={unreadNotificationCount}
      onSignOut={live?.onSignOut}
      households={live?.householdMemberships}
      onSelectHousehold={live?.onSelectHousehold}
      onJoinHousehold={live?.onJoinHousehold}
    />
    <main className="main-content">
      <TopBar
        onMenu={() => setMenuOpen(true)}
        onNavigate={navigate}
        currentUser={user}
        unreadCount={unreadNotificationCount}
      />
      <div className={`page-content${activePage === 'dashboard' ? ' page-content-dashboard' : ''}`}>
        <StatusBanner status={live?.status} onDismiss={live?.onDismissStatus} demoExit={demoExit} />

        {activePage === 'dashboard'
          ? <Dashboard
              onNavigate={navigate}
              user={user}
              household={household}
              chores={choreData}
              availability={availabilityData}
              asOfDate={asOfDate}
              live={live}
              plan={aiPlanData}
              completionEvents={completionEvents}
            />
          : activePage === 'chores'
            ? <ChoreManagement
                chores={choreData}
                onChoresChange={updateChores}
                household={household}
                asOfDate={asOfDate}
                aiAvailable={live ? live.aiAssignmentAvailable : true}
                onPrepareReminder={prepareReminder}
              />
            : activePage === 'roommates'
              ? <RoommateProfiles
                  household={household}
                  chores={choreData}
                  preferenceChores={live?.preferenceChores}
                  editableMemberId={live ? user.id : null}
                  fairness={live?.fairness}
                  historyStart={live?.historyStart}
                  completionEvents={completionEvents}
                  accountabilityChores={live?.accountabilityChores}
                  preferences={preferenceData}
                  onPreferencesChange={updatePreferences}
                  onUploadProfilePhoto={live?.onUploadProfilePhoto}
                  onRemoveProfilePhoto={live?.onRemoveProfilePhoto}
                  asOfDate={asOfDate}
                />
              : activePage === 'availability'
                ? <AvailabilityCalendar
                    household={household}
                    availability={availabilityData}
                    onAvailabilityChange={updateAvailability}
                    user={user}
                    asOfDate={asOfDate}
                    weekly={Boolean(live)}
                  />
                : activePage === 'ai-plan'
                  ? <>
                      <AIPlanReview
                        plan={aiPlanData}
                        onPlanChange={updatePlan}
                        household={household}
                        availability={availabilityData}
                        live={live}
                        hasPendingAi={hasPendingAi}
                        onGenerateDemoPlan={generateDemoPlan}
                      />
                      {aiPlanData.status === 'approved' && live?.isAdmin &&
                        <EmailApproval live={live} kind="approved_schedule" planId={aiPlanData.id} />}
                    </>
                  : activePage === 'notifications'
                    ? <>
                        <Notifications
                          notifications={notificationData}
                          onNotificationsChange={updateNotifications}
                          household={household}
                        />
                        <ChoreReminders
                          live={live}
                          chores={choreData}
                          members={household.members}
                          asOfDate={asOfDate}
                          focusId={reminderFocus}
                        />
                        <EmailApproval live={live} kind="chore_assignments" />
                      </>
                    : <PlaceholderPage page={activePage} onNavigate={navigate} />}
      </div>
    </main>
  </div>
}

export default App
