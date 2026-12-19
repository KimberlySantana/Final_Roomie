import { useEffect, useRef, useState } from 'react'
import { Avatar, Brand, Icon } from './Shared'

export const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'chores', label: 'Chores', icon: 'check' },
  { id: 'roommates', label: 'Roommates', icon: 'users' },
  { id: 'availability', label: 'Availability Calendar', icon: 'calendar' },
  { id: 'ai-plan', label: 'AI Plan Review', icon: 'sparkle' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
]

export function Sidebar({ activePage, onNavigate, open, onClose, household, currentUser, unreadCount = 0, onSignOut = null, households = [], onSelectHousehold, onJoinHousehold }) {
  const [householdMenuOpen, setHouseholdMenuOpen] = useState(false)
  const [showJoinForm, setShowJoinForm] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [joinMessage, setJoinMessage] = useState(null)
  const [joining, setJoining] = useState(false)
  const householdPickerRef = useRef(null)

  useEffect(() => {
    if (!householdMenuOpen) return undefined
    const closeOnOutsideClick = (event) => {
      if (!householdPickerRef.current?.contains(event.target)) setHouseholdMenuOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setHouseholdMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [householdMenuOpen])

  const toggleHouseholdMenu = () => {
    setHouseholdMenuOpen((isOpen) => !isOpen)
    setShowJoinForm(false)
    setInviteCode('')
    setJoinMessage(null)
  }

  const submitJoin = async (event) => {
    event.preventDefault()
    const code = inviteCode.trim()
    if (!code) {
      setJoinMessage({ tone: 'error', text: 'Enter an invitation code.' })
      return
    }
    setJoining(true)
    setJoinMessage(null)
    try {
      const householdName = await onJoinHousehold(code)
      setInviteCode('')
      setJoinMessage({ tone: 'success', text: `Joined ${householdName}. Select it above to switch households.` })
    } catch (error) {
      setJoinMessage({ tone: 'error', text: error.message || 'Could not join that household. Check the invitation code and try again.' })
    } finally {
      setJoining(false)
    }
  }

  return <>
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Main navigation">
      <div className="sidebar-top"><Brand /><button className="icon-button sidebar-close" onClick={onClose} aria-label="Close navigation"><Icon name="close" /></button></div>
      <div className="household-picker" ref={householdPickerRef}>
        <button type="button" className="household-switcher" aria-haspopup="true" aria-expanded={householdMenuOpen} onClick={toggleHouseholdMenu}>
          <span className="household-icon"><Icon name="home" size={18} /></span><span className="household-copy"><small>Household</small><strong>{household.name}</strong></span><Icon name="chevron" size={16} />
        </button>
        {householdMenuOpen && <div className="household-menu" role="dialog" aria-label="Choose or join a household">
          <p className="household-menu-label">Your households</p>
          <div className="household-options">
            {households.map((membership) => {
              const item = membership.households
              if (!item) return null
              const selected = item.id === household.id
              return <button key={item.id} type="button" className={`household-option${selected ? ' household-option-active' : ''}`} aria-current={selected ? 'true' : undefined} onClick={() => { onSelectHousehold?.(item.id); setHouseholdMenuOpen(false) }}>
                <span>{item.name}</span>{selected && <Icon name="check" size={15} />}
              </button>
            })}
          </div>
          {onJoinHousehold && !showJoinForm && <button type="button" className="household-join-link" onClick={() => { setShowJoinForm(true); setJoinMessage(null) }}><Icon name="plus" size={15} /> Join household</button>}
          {onJoinHousehold && showJoinForm && <form className="household-join-form" onSubmit={submitJoin}>
            <label htmlFor="household-invite-code">Invitation code</label>
            <input id="household-invite-code" value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} autoComplete="off" maxLength={40} placeholder="Enter code" disabled={joining} />
            <div className="household-join-actions"><button type="button" className="household-cancel" disabled={joining} onClick={() => { setShowJoinForm(false); setJoinMessage(null) }}>Cancel</button><button type="submit" className="primary-button" disabled={joining || !inviteCode.trim()}>{joining ? 'Joining…' : 'Join'}</button></div>
            {joinMessage && <p className={`household-join-message household-join-message-${joinMessage.tone}`} role={joinMessage.tone === 'error' ? 'alert' : 'status'}>{joinMessage.text}</p>}
          </form>}
        </div>}
      </div>
      <nav className="nav-list"><p className="nav-label">Workspace</p>{navItems.map((item) => <button key={item.id} className={`nav-item ${activePage === item.id ? 'nav-item-active' : ''}`} onClick={() => onNavigate(item.id)}><span className="nav-icon"><Icon name={item.icon} size={19} /></span><span>{item.label}</span>{item.id === 'notifications' && unreadCount > 0 && <span className="nav-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="tip-card"><span className="tip-icon"><Icon name="sparkle" size={17} /></span><strong>Keep it balanced</strong><p>Roomie is here to make shared living feel lighter.</p><button onClick={() => onNavigate('ai-plan')}>Try AI Plan Review <Icon name="arrow" size={14} /></button></div><div className="sidebar-user"><Avatar initials={currentUser.initials} color={currentUser.color} photoUrl={currentUser.photoUrl} small /><span><strong>{currentUser.name}</strong><small>{currentUser.role}</small></span>{onSignOut ? <button type="button" className="text-button sign-out-button" onClick={onSignOut}>Sign out</button> : <Icon name="more" size={18} />}</div></div>
    </aside>
    {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={onClose} />}
  </>
}

export function TopBar({ onMenu, onNavigate, currentUser, unreadCount = 0 }) {
  return <header className="topbar"><button className="icon-button mobile-menu" onClick={onMenu} aria-label="Open navigation"><Icon name="menu" /></button><div className="mobile-brand"><Brand /></div><div className="topbar-actions"><button className="icon-button notification-button" onClick={() => onNavigate('notifications')} aria-label={`${unreadCount} unread notifications`}><Icon name="bell" size={20} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}</button><button className="profile-chip" onClick={() => onNavigate('roommates')}><Avatar initials={currentUser.initials} color={currentUser.color} photoUrl={currentUser.photoUrl} small /><span>{currentUser.name}</span><Icon name="chevron" size={15} /></button></div></header>
}
