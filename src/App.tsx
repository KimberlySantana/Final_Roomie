import { useState } from 'react'
import { isSupabaseConfigured } from './lib/supabaseClient'
import type { ChoreCard } from './types'
import BackendSetup from './components/BackendSetup'
import TemporaryStagingSecurityTest from './components/TemporaryStagingSecurityTest'

const choreCards: ChoreCard[] = [
  {
    name: 'Kitchen reset',
    assignee: 'Maya',
    day: 'Monday',
    state: 'done',
    tone: 'mint',
  },
  {
    name: 'Take out bins',
    assignee: 'Jordan',
    day: 'Tuesday',
    state: 'in-progress',
    tone: 'peach',
  },
  {
    name: 'Vacuum common areas',
    assignee: 'You',
    day: 'Wednesday',
    state: 'up-next',
    tone: 'lavender',
  },
  {
    name: 'Bathroom refresh',
    assignee: 'Alex',
    day: 'Thursday',
    state: 'up-next',
    tone: 'sky',
  },
]

const stateLabel: Record<ChoreCard['state'], string> = {
  done: 'Completed',
  'in-progress': 'In progress',
  'up-next': 'Up next',
}

function App() {
  const [weekOffset, setWeekOffset] = useState(0)
  const [isDraftStarted, setIsDraftStarted] = useState(false)

  const weekLabel = weekOffset === 0 ? 'This week' : weekOffset > 0 ? 'Next week' : 'Last week'

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">R</div>
          <div>
            <p className="brand-name">Roomie</p>
            <p className="brand-caption">Fair chores, calmer homes.</p>
          </div>
        </div>

        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#dashboard">
            <span aria-hidden="true">⌂</span> Dashboard
          </a>
          <a className="nav-link" href="#chores">
            <span aria-hidden="true">✓</span> Chores
          </a>
          <a className="nav-link" href="#roommates">
            <span aria-hidden="true">♧</span> Roommates
          </a>
          <a className="nav-link" href="#preferences">
            <span aria-hidden="true">◌</span> Preferences
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="household-card">
            <div className="household-avatar">AP</div>
            <div>
              <p className="eyebrow">Your household</p>
              <p className="household-name">Apartment 4B</p>
            </div>
            <button className="icon-button" aria-label="Household options">
              •••
            </button>
          </div>
          <p className="sidebar-note">Small steps make shared spaces feel better.</p>
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div>
            <p className="eyebrow">Wednesday, October 15</p>
            <h1>Good morning, Casey <span aria-hidden="true">✦</span></h1>
          </div>
          <div className="topbar-actions">
            <button className="quiet-button" type="button">Help</button>
            <button className="profile-button" type="button" aria-label="Open Casey's profile">
              <span className="profile-avatar">C</span>
              <span>Casey</span>
              <span aria-hidden="true">⌄</span>
            </button>
          </div>
        </header>

        <section className="hero-card">
          <div className="hero-copy">
            <p className="eyebrow">Weekly rhythm</p>
            <h2>A little structure goes a long way.</h2>
            <p>
              Keep the home team in sync with a plan shaped around everyone&apos;s real week—not just a
              perfectly even spreadsheet.
            </p>
            <button
              className="primary-button"
              type="button"
              onClick={() => setIsDraftStarted(true)}
            >
              {isDraftStarted ? 'Draft started' : 'Start a draft plan'} <span aria-hidden="true">→</span>
            </button>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="sun"></div>
            <div className="plant plant-one"></div>
            <div className="plant plant-two"></div>
            <div className="room-table"></div>
            <div className="room-chair"></div>
            <div className="room-mug"></div>
          </div>
        </section>

        <section className="section-heading">
          <div>
            <p className="eyebrow">A quick look</p>
            <h2>Home at a glance</h2>
          </div>
          <button className="text-button" type="button">View activity <span aria-hidden="true">→</span></button>
        </section>

        <section className="stats-grid" aria-label="Household chore summary">
          <article className="stat-card stat-card-mint">
            <span className="stat-icon" aria-hidden="true">✓</span>
            <div>
              <p className="stat-value">8</p>
              <p className="stat-label">Chores completed</p>
            </div>
            <span className="stat-trend">+2 this week</span>
          </article>
          <article className="stat-card stat-card-peach">
            <span className="stat-icon" aria-hidden="true">◷</span>
            <div>
              <p className="stat-value">4</p>
              <p className="stat-label">Roommates synced</p>
            </div>
            <span className="stat-trend">All active</span>
          </article>
          <article className="stat-card stat-card-lavender">
            <span className="stat-icon" aria-hidden="true">✦</span>
            <div>
              <p className="stat-value">1</p>
              <p className="stat-label">Plan ready to review</p>
            </div>
            <span className="stat-trend">Needs your say</span>
          </article>
        </section>

        <BackendSetup />
        <TemporaryStagingSecurityTest />

        <section className="plan-section" id="chores">
          <div className="section-heading plan-heading">
            <div>
              <p className="eyebrow">Shared schedule</p>
              <h2>{weekLabel}&apos;s plan</h2>
            </div>
            <div className="week-controls">
              <button className="round-button" type="button" onClick={() => setWeekOffset((value) => value - 1)} aria-label="Previous week">←</button>
              <button className="round-button" type="button" onClick={() => setWeekOffset((value) => value + 1)} aria-label="Next week">→</button>
            </div>
          </div>
          <div className="chore-list">
            {choreCards.map((chore) => (
              <article className={`chore-row ${chore.tone}`} key={chore.name}>
                <div className="chore-day">
                  <span className="day-dot"></span>
                  <span>{chore.day}</span>
                </div>
                <div className="chore-name">
                  <h3>{chore.name}</h3>
                  <p>Assigned to {chore.assignee}</p>
                </div>
                <span className={`status-pill ${chore.state}`}>{stateLabel[chore.state]}</span>
                <button className="row-arrow" type="button" aria-label={`Open ${chore.name}`}>→</button>
              </article>
            ))}
          </div>
        </section>

        <section className="bottom-grid" id="roommates">
          <article className="panel-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">The home team</p>
                <h2>Roommates</h2>
              </div>
              <button className="text-button" type="button">Manage <span aria-hidden="true">→</span></button>
            </div>
            <div className="roommate-list">
              <div className="roommate-row"><span className="mini-avatar avatar-blue">M</span><span>Maya</span><span className="presence">In sync</span></div>
              <div className="roommate-row"><span className="mini-avatar avatar-orange">J</span><span>Jordan</span><span className="presence">In sync</span></div>
              <div className="roommate-row"><span className="mini-avatar avatar-purple">A</span><span>Alex</span><span className="presence">In sync</span></div>
            </div>
          </article>
          <article className="panel-card review-card">
            <div className="review-sparkle" aria-hidden="true">✦</div>
            <p className="eyebrow">Your checkpoint</p>
            <h2>Review before it becomes real.</h2>
            <p>Roomie will always show a draft first. You decide what gets approved and added to your calendar.</p>
            <button className="secondary-button" type="button">Open review queue <span aria-hidden="true">→</span></button>
          </article>
        </section>

        <footer className="app-footer">
          <span>{isSupabaseConfigured ? 'Supabase environment detected' : 'Local demo mode'}</span>
          <span>Roomie BUS 4498 team final · Core auth foundation</span>
        </footer>
      </main>
    </div>
  )
}

export default App
