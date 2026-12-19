import { useState } from 'react'
import { Avatar, Icon, PageHeader } from './Shared'
import { formatCalendarDate, getMember } from '../data/mockData'

const notificationFilters = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'read', label: 'Read' },
]

const notificationDetails = {
  upcoming: { label: 'Upcoming chore', icon: 'calendar', tone: 'purple' },
  overdue: { label: 'Overdue chore', icon: 'bell', tone: 'peach' },
  schedule: { label: 'Approved schedule', icon: 'check', tone: 'mint' },
}

function NotificationRow({ notification, members, householdName, onMarkRead }) {
  const detail = notificationDetails[notification.type] || notificationDetails.upcoming
  const member = notification.assignedTo ? getMember(notification.assignedTo, members) : null
  return <article className={`notification-row ${notification.read ? 'notification-row-read' : 'notification-row-unread'}`}><span className={`notification-type-icon notification-type-${detail.tone}`}><Icon name={detail.icon} size={18} /></span><div className="notification-copy"><div className="notification-meta"><span>{detail.label}</span>{!notification.read && <i>New</i>}</div><h2>{notification.choreName}</h2><p>{notification.message}</p><div className="notification-context">{member ? <span><Avatar initials={member.initials} color={member.color} photoUrl={member.photoUrl} small />Assigned to {member.name}</span> : <span><Icon name="users" size={14} />{householdName}</span>}<span><Icon name="calendar" size={13} />{formatCalendarDate(notification.date)}</span></div></div><div className="notification-actions">{!notification.read ? <button type="button" className="mark-read-button" onClick={() => onMarkRead(notification.id)}>Mark as read</button> : <span className="read-label"><Icon name="check" size={13} />Read</span>}</div></article>
}

function NotificationState({ type, onRetry }) {
  if (type === 'loading') return <div className="notification-state"><span className="loading-spinner" /><strong>Loading notifications</strong><p>Checking the household activity feed.</p></div>
  return <div className="notification-state notification-state-error"><span className="notification-state-icon"><Icon name="bell" size={22} /></span><strong>Notifications are unavailable</strong><p>We couldn’t load the household activity feed. Try again in a moment.</p><button type="button" className="primary-button" onClick={onRetry}>Retry <Icon name="arrow" size={15} /></button></div>
}

export default function Notifications({ notifications, onNotificationsChange, household, loading = false, error = false, onRetry = () => {} }) {
  const [activeFilter, setActiveFilter] = useState('all')
  const unreadCount = notifications.filter((notification) => !notification.read).length
  const filteredNotifications = notifications.filter((notification) => activeFilter === 'all' || activeFilter === 'unread' && !notification.read || activeFilter === 'read' && notification.read)
  const filterCounts = { all: notifications.length, unread: unreadCount, read: notifications.length - unreadCount }
  const markRead = (notificationId) => onNotificationsChange((current) => current.map((notification) => notification.id === notificationId ? { ...notification, read: true } : notification))
  const markAllRead = () => onNotificationsChange((current) => current.map((notification) => ({ ...notification, read: true })))

  return <div className="notifications-page"><PageHeader eyebrow={`${household.name} · Activity feed`} title="Notifications" description="A quiet place for chore reminders, overdue tasks, and household decisions." action={{ label: 'Mark all as read', icon: 'check', disabled: unreadCount === 0 }} onAction={markAllRead} /><div className="notifications-overview"><div><span className="notification-overview-icon"><Icon name="bell" size={18} /></span><div><strong>{unreadCount}</strong><span>{unreadCount === 1 ? 'unread notification' : 'unread notifications'}</span></div></div><p>Stay close to what needs attention around the house.</p></div><div className="notification-delivery-note"><Icon name="sparkle" size={15} /><span><strong>In-app notifications are active.</strong> Email delivery is kept separate and will be handled by the backend through Resend.</span></div>{loading || error ? <NotificationState type={loading ? 'loading' : 'error'} onRetry={onRetry} /> : <><div className="notification-filter-bar"><div className="notification-filters" role="tablist" aria-label="Filter notifications">{notificationFilters.map((filter) => <button type="button" role="tab" aria-selected={activeFilter === filter.id} className={activeFilter === filter.id ? 'notification-filter-active' : ''} key={filter.id} onClick={() => setActiveFilter(filter.id)}>{filter.label}<span>{filterCounts[filter.id]}</span></button>)}</div><span className="notification-filter-hint">{filteredNotifications.length} {filteredNotifications.length === 1 ? 'item' : 'items'}</span></div>{filteredNotifications.length ? <section className="notification-list" aria-label="Notifications">{filteredNotifications.map((notification) => <NotificationRow key={notification.id} notification={notification} members={household.members} householdName={household.name} onMarkRead={markRead} />)}</section> : <section className="notification-empty panel"><span className="notification-empty-icon"><Icon name="bell" size={24} /></span><h2>{activeFilter === 'unread' ? 'You’re all caught up' : `No ${activeFilter} notifications`}</h2><p>{activeFilter === 'unread' ? 'New household updates will appear here when something needs your attention.' : 'Try another filter or check back after the household has some activity.'}</p></section>}</>}</div>
}
