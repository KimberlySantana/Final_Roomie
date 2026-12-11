import { Avatar, Brand, Icon } from './Shared'

export const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'chores', label: 'Chores', icon: 'check' },
  { id: 'roommates', label: 'Roommates', icon: 'users' },
  { id: 'availability', label: 'Availability Calendar', icon: 'calendar' },
  { id: 'ai-plan', label: 'AI Plan Review', icon: 'sparkle' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
]

export function Sidebar({ activePage, onNavigate, open, onClose, household, currentUser, unreadCount = 0, onSignOut = null }) {
  return <>
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Main navigation">
      <div className="sidebar-top"><Brand /><button className="icon-button sidebar-close" onClick={onClose} aria-label="Close navigation"><Icon name="close" /></button></div>
      <div className="household-switcher"><span className="household-icon"><Icon name="home" size={18} /></span><span className="household-copy"><small>Household</small><strong>{household.name}</strong></span><Icon name="chevron" size={16} /></div>
      <nav className="nav-list"><p className="nav-label">Workspace</p>{navItems.map((item) => <button key={item.id} className={`nav-item ${activePage === item.id ? 'nav-item-active' : ''}`} onClick={() => onNavigate(item.id)}><span className="nav-icon"><Icon name={item.icon} size={19} /></span><span>{item.label}</span>{item.id === 'notifications' && unreadCount > 0 && <span className="nav-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="tip-card"><span className="tip-icon"><Icon name="sparkle" size={17} /></span><strong>Keep it balanced</strong><p>Roomie is here to make shared living feel lighter.</p><button onClick={() => onNavigate('ai-plan')}>Try AI Plan Review <Icon name="arrow" size={14} /></button></div><div className="sidebar-user"><Avatar initials={currentUser.initials} color={currentUser.color} small /><span><strong>{currentUser.name}</strong><small>{currentUser.role}</small></span>{onSignOut ? <button type="button" className="text-button sign-out-button" onClick={onSignOut}>Sign out</button> : <Icon name="more" size={18} />}</div></div>
    </aside>
    {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={onClose} />}
  </>
}

export function TopBar({ onMenu, onNavigate, currentUser, unreadCount = 0 }) {
  return <header className="topbar"><button className="icon-button mobile-menu" onClick={onMenu} aria-label="Open navigation"><Icon name="menu" /></button><div className="mobile-brand"><Brand /></div><div className="topbar-actions"><button className="icon-button notification-button" onClick={() => onNavigate('notifications')} aria-label={`${unreadCount} unread notifications`}><Icon name="bell" size={20} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}</button><button className="profile-chip" onClick={() => onNavigate('roommates')}><Avatar initials={currentUser.initials} color={currentUser.color} small /><span>{currentUser.name}</span><Icon name="chevron" size={15} /></button></div></header>
}
