import { useEffect, useState } from 'react'
import { Avatar, Icon, PageHeader } from './components/Shared'
import { navItems, Sidebar, TopBar } from './components/Navigation'
import ChoreManagement from './components/ChoreManagement'
import RoommateProfiles from './components/RoommateProfiles'
import AvailabilityCalendar from './components/AvailabilityCalendar'
import AIPlanReview from './components/AIPlanReview'
import Notifications from './components/Notifications'
import { createMockAiPlan, createMockNotifications, formatDueDate, getChoreSets, getHouseholdMetrics, getMember, getRoommateSummaries, isOverdue, mockAsOfDate, mockAvailability, mockChores, mockHousehold, mockPreferences, mockUser } from './data/mockData'
import './App.css'

function ChoreRow({ chore, members, asOfDate, onNavigate }) {
  const member = getMember(chore.assignedTo, members)
  const overdue = isOverdue(chore, asOfDate)
  const status = chore.completed ? 'Complete' : overdue ? 'Overdue' : 'Open'
  return <button className={`chore-row ${chore.completed ? 'chore-row-complete' : ''} ${overdue ? 'chore-row-overdue' : ''}`} onClick={() => onNavigate('chores')}><span className={`chore-icon chore-icon-${chore.tone}`}><Icon name={chore.icon} size={18} /></span><span className="chore-details"><strong>{chore.title}</strong><small><span className="row-avatar"><Avatar initials={member.initials} color={member.color} small /></span>{member.name}<i />Due {formatDueDate(chore.dueDate, asOfDate)}</small></span><span className={`status-pill status-${status.toLowerCase()}`}>{status}</span><Icon name="chevron" size={17} /></button>
}

function HouseholdInfo({ household }) {
  return <section className="household-strip" aria-label="Household information"><div className="household-summary"><span className="household-icon"><Icon name="home" size={19} /></span><div><p className="eyebrow">Household</p><h2>{household.name}</h2><span>{household.members.length} roommates</span></div></div><div className="member-summary"><p className="eyebrow">Members</p><div className="member-stack">{household.members.map((member) => <Avatar key={member.id} initials={member.initials} color={member.color} />)}</div><span>{household.members.map((member) => member.name).join(' · ')}</span></div></section>
}

function WeeklyProgress({ metrics }) {
  return <section className="panel progress-panel"><div className="panel-heading"><div><p className="eyebrow">This week</p><h2>Weekly progress</h2></div><span className="progress-percentage">{metrics.completionPercentage}%</span></div><div className="progress-copy"><strong>{metrics.completed} of {metrics.assigned} chores complete</strong><span>{metrics.remaining} remaining to keep the house on track</span></div><div className="progress-track" role="progressbar" aria-valuenow={metrics.completionPercentage} aria-valuemin="0" aria-valuemax="100" aria-label={`${metrics.completionPercentage}% of chores completed`}><span style={{ width: `${metrics.completionPercentage}%` }} /></div><div className="progress-stats"><div><strong>{metrics.assigned}</strong><small>Assigned</small></div><div><strong>{metrics.completed}</strong><small>Completed</small></div><div><strong>{metrics.remaining}</strong><small>Remaining</small></div></div></section>
}

function OverdueChores({ chores, members, asOfDate, onNavigate }) {
  return <section className="panel overdue-panel"><div className="panel-heading"><div><p className="eyebrow eyebrow-overdue">Needs attention</p><h2>Overdue chores</h2></div><span className="overdue-count">{chores.length}</span></div>{chores.length ? <div className="chore-list">{chores.map((chore) => <ChoreRow key={chore.id} chore={chore} members={members} asOfDate={asOfDate} onNavigate={onNavigate} />)}</div> : <p className="empty-state">Nothing overdue. Nice work, household.</p>}</section>
}

function RoommateCompletionSummary({ summaries }) {
  return <section className="panel roommate-summary-panel"><div className="panel-heading"><div><p className="eyebrow">Shared effort</p><h2>Roommate completion</h2></div><Icon name="users" size={18} /></div><div className="summary-table"><div className="summary-row summary-head"><span>Roommate</span><span>Chores</span><span>Complete</span><span>Progress</span></div>{summaries.map((member) => <div className="summary-row" key={member.id}><span className="summary-person"><Avatar initials={member.initials} color={member.color} small /><strong>{member.name}</strong></span><span>{member.assignedChores}</span><span>{member.completedChores}</span><span className="summary-progress"><span className="completion-meter"><span style={{ width: `${member.completionPercentage}%` }} /></span><strong>{member.completionPercentage}%</strong></span></div>)}</div></section>
}

function SharedSchedule({ onNavigate }) {
  return <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">Coming up</p><h2>Shared schedule</h2></div><button className="icon-button" onClick={() => onNavigate('availability')} aria-label="View full calendar"><Icon name="arrow" size={18} /></button></div><div className="schedule-card"><div className="schedule-date"><span>WED</span><strong>25</strong><small>OCT</small></div><div><strong>Everyone’s home</strong><p>A great night for a reset and shared dinner.</p></div><span className="schedule-dot" /></div><div className="schedule-card schedule-card-muted"><div className="schedule-date"><span>THU</span><strong>26</strong><small>OCT</small></div><div><strong>Jordan is out</strong><p>Available after 6:00 PM</p></div></div><button className="outline-button" onClick={() => onNavigate('availability')}>Open availability calendar <Icon name="arrow" size={15} /></button><div className="schedule-ai-callout"><span className="review-icon"><Icon name="sparkle" size={18} /></span><div><p className="eyebrow">A little help from Roomie</p><strong>Ready to make next week fairer?</strong><button className="text-button" onClick={() => onNavigate('ai-plan')}>Review with AI <Icon name="arrow" size={15} /></button></div></div></section>
}

function Dashboard({ onNavigate, user, household, chores, asOfDate }) {
  const metrics = getHouseholdMetrics(chores)
  const { upcoming, overdue } = getChoreSets(chores, asOfDate)
  const summaries = getRoommateSummaries(chores, household.members)
  const nextDeadline = upcoming.find((chore) => !chore.completed) || upcoming[0]
  return <div className="dashboard-page">
    <PageHeader eyebrow="Tuesday, October 24, 2024" title={`Good morning, ${user.name}`} description={`Here’s what’s happening around ${household.name} today.`} action={{ label: 'Add a chore', icon: 'plus' }} onAction={() => onNavigate('chores')} />
    <section className="welcome-card" aria-label="Household overview"><div className="welcome-content"><div className="welcome-kicker"><span className="mini-sparkle"><Icon name="sparkle" size={13} /></span> Your household at a glance</div><h2>Small routines,<br /><em>shared together.</em></h2><p>Everyone’s showing up this week. Keep the good rhythm going.</p><button className="light-button" onClick={() => onNavigate('chores')}>View chore board <Icon name="arrow" size={15} /></button></div><div className="welcome-art" aria-hidden="true"><div className="orb orb-one" /><div className="orb orb-two" /><div className="orb orb-three" /><div className="art-house"><span className="art-roof" /><span className="art-window window-one" /><span className="art-window window-two" /><span className="art-door" /></div><span className="art-sun"><Icon name="sun" size={24} /></span><span className="art-leaf leaf-one" /><span className="art-leaf leaf-two" /></div></section>
    <HouseholdInfo household={household} />
    <section className="stat-grid" aria-label="Household stats"><div className="stat-card"><span className="stat-icon stat-icon-lilac"><Icon name="check" size={19} /></span><div><p>Chores completed</p><strong>{metrics.completed} / {metrics.assigned}</strong><span className="stat-detail">{metrics.completionPercentage}% this week</span></div></div><div className="stat-card"><span className="stat-icon stat-icon-peach"><Icon name="calendar" size={19} /></span><div><p>Next deadline</p><strong>{nextDeadline ? formatDueDate(nextDeadline.dueDate, asOfDate) : 'Clear'}</strong><span className="stat-detail">{nextDeadline?.title || 'No open chores'}</span></div></div><div className="stat-card"><span className="stat-icon stat-icon-mint"><Icon name="users" size={19} /></span><div><p>Household pulse</p><strong>{household.members.length} roommates</strong><span className="stat-detail">{metrics.remaining} chores remaining</span></div></div></section>
    <div className="content-grid"><section className="panel chore-panel"><div className="panel-heading"><div><p className="eyebrow">Keep things moving</p><h2>Upcoming chores</h2></div><button className="text-button" onClick={() => onNavigate('chores')}>See all <Icon name="arrow" size={15} /></button></div>{upcoming.length ? <div className="chore-list">{upcoming.map((chore) => <ChoreRow key={chore.id} chore={chore} members={household.members} asOfDate={asOfDate} onNavigate={onNavigate} />)}</div> : <p className="empty-state">No upcoming chores yet. Add one from the Chores page.</p>}</section><div className="dashboard-side-stack"><WeeklyProgress metrics={metrics} /><OverdueChores chores={overdue} members={household.members} asOfDate={asOfDate} onNavigate={onNavigate} /></div></div>
    <div className="content-grid bottom-grid"><RoommateCompletionSummary summaries={summaries} /><SharedSchedule onNavigate={onNavigate} /></div>
  </div>
}

const placeholderContent = {
  chores: { eyebrow: 'Shared responsibilities', title: 'Chore board', description: 'Keep the home running smoothly with a plan everyone can see.', icon: 'check', titleCard: 'Your chore board is ready to grow', body: 'This space will bring assignments, due dates, and completion history into one calm, shared view.' },
  roommates: { eyebrow: 'Your household', title: 'Roommates', description: 'See who’s home, check in, and keep household details up to date.', icon: 'users', titleCard: 'Your household crew', body: 'Invite roommates, set preferences, and make sure everyone has a voice in the plan.' },
  availability: { eyebrow: 'Plan around real life', title: 'Availability calendar', description: 'Coordinate busy schedules and find the best time for shared tasks.', icon: 'calendar', titleCard: 'A clearer view of the week', body: 'Calendar availability and shared events will live here, so plans can flex with everyone’s real schedule.' },
  'ai-plan': { eyebrow: 'Thoughtful planning', title: 'AI Plan Review', description: 'Get a second set of eyes on your chore plan before the week begins.', icon: 'sparkle', titleCard: 'Your next fair plan is close', body: 'Roomie will look at preferences, availability, and past assignments to help your household find a balanced rhythm.' },
  notifications: { eyebrow: 'Stay in the loop', title: 'Notifications', description: 'A quiet place for reminders, check-ins, and household updates.', icon: 'bell', titleCard: 'You’re all caught up', body: 'New chore reminders and household updates will appear here as your Roomie space gets moving.' },
}

function PlaceholderPage({ page, onNavigate }) {
  const content = placeholderContent[page]
  return <div className="placeholder-page"><PageHeader eyebrow={content.eyebrow} title={content.title} description={content.description} /><div className="placeholder-card"><span className="placeholder-icon"><Icon name={content.icon} size={27} /></span><h2>{content.titleCard}</h2><p>{content.body}</p><div className="placeholder-actions"><button className="primary-button" onClick={() => onNavigate('dashboard')}>Back to dashboard</button><button className="text-button" onClick={() => onNavigate('dashboard')}>Explore the overview <Icon name="arrow" size={15} /></button></div></div></div>
}

function App({ user = mockUser, household = mockHousehold, chores = mockChores, preferences = mockPreferences, availability = mockAvailability, notifications = null, asOfDate = mockAsOfDate }) {
  const getPageFromHash = () => {
    const hash = window.location.hash.slice(1)
    return navItems.some((item) => item.id === hash) ? hash : 'dashboard'
  }
  const [activePage, setActivePage] = useState(getPageFromHash)
  const [menuOpen, setMenuOpen] = useState(false)
  const [choreData, setChoreData] = useState(chores)
  const [preferenceData, setPreferenceData] = useState(preferences)
  const [availabilityData, setAvailabilityData] = useState(availability)
  const [aiPlanData, setAiPlanData] = useState(() => createMockAiPlan({ chores, household, preferences, availability, asOfDate }))
  const [notificationData, setNotificationData] = useState(() => notifications || createMockNotifications({ chores, household, asOfDate }))
  const unreadNotificationCount = notificationData.filter((notification) => !notification.read).length
  useEffect(() => { if (notifications) { setNotificationData(notifications); return } setNotificationData((current) => { const readState = new Map(current.map((notification) => [notification.id, notification.read])); return createMockNotifications({ chores: choreData, household, asOfDate }).map((notification) => ({ ...notification, read: readState.has(notification.id) ? readState.get(notification.id) : notification.read })) }) }, [choreData, household, asOfDate, notifications])
  useEffect(() => { setAiPlanData((current) => { let changed = false; const nextAssignments = current.assignments.filter((assignment) => choreData.some((chore) => chore.id === assignment.choreId)).map((assignment) => { const source = choreData.find((chore) => chore.id === assignment.choreId); const next = { ...assignment, title: source.title, description: source.description, difficulty: source.difficulty, estimatedEffort: source.estimatedEffort }; if (assignment.title !== next.title || assignment.description !== next.description || assignment.difficulty !== next.difficulty || assignment.estimatedEffort !== next.estimatedEffort) changed = true; return next }); if (nextAssignments.length !== current.assignments.length) changed = true; return changed ? { ...current, assignments: nextAssignments } : current }) }, [choreData])
  useEffect(() => { const handleHashChange = () => setActivePage(getPageFromHash()); window.addEventListener('hashchange', handleHashChange); if (!window.location.hash) window.history.replaceState({}, '', '#dashboard'); return () => window.removeEventListener('hashchange', handleHashChange) }, [])
  const navigate = (page) => { window.location.hash = page; setActivePage(page); setMenuOpen(false) }
  return <div className="app-frame"><Sidebar activePage={activePage} onNavigate={navigate} open={menuOpen} onClose={() => setMenuOpen(false)} household={household} currentUser={user} unreadCount={unreadNotificationCount} /><main className="main-content"><TopBar onMenu={() => setMenuOpen(true)} onNavigate={navigate} currentUser={user} unreadCount={unreadNotificationCount} /><div className="page-content">{activePage === 'dashboard' ? <Dashboard onNavigate={navigate} user={user} household={household} chores={choreData} asOfDate={asOfDate} /> : activePage === 'chores' ? <ChoreManagement chores={choreData} onChoresChange={setChoreData} household={household} asOfDate={asOfDate} /> : activePage === 'roommates' ? <RoommateProfiles household={household} chores={choreData} preferences={preferenceData} onPreferencesChange={setPreferenceData} asOfDate={asOfDate} /> : activePage === 'availability' ? <AvailabilityCalendar household={household} availability={availabilityData} onAvailabilityChange={setAvailabilityData} user={user} asOfDate={asOfDate} /> : activePage === 'ai-plan' ? <AIPlanReview plan={aiPlanData} onPlanChange={setAiPlanData} household={household} availability={availabilityData} /> : activePage === 'notifications' ? <Notifications notifications={notificationData} onNotificationsChange={setNotificationData} household={household} /> : <PlaceholderPage page={activePage} onNavigate={navigate} />}</div></main></div>
}

export default App
