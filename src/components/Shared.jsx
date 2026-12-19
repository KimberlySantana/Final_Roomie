import { useState } from 'react'

export function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  const icons = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    check: <><path d="m5 12 4 4L19 6" /><path d="M4 4h5" /><path d="M4 20h5" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="m8 15 2 2 5-5" /></>,
    sparkle: <><path d="m12 3-1.4 4.6a2 2 0 0 1-1.3 1.3L4.7 10.3l4.6 1.4a2 2 0 0 1 1.3 1.3L12 17.6l1.4-4.6a2 2 0 0 1 1.3-1.3l4.6-1.4-4.6-1.4a2 2 0 0 1-1.3-1.3L12 3Z" /><path d="m19 16-.5 1.5L17 18l1.5.5L19 20l.5-1.5L21 18l-1.5-.5L19 16Z" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" /></>,
    recycle: <><path d="m7 19-3-5 3-5" /><path d="M4 14h9a4 4 0 0 0 3.5-2l1.2-2" /><path d="m17 5 3 5-3 5" /><path d="M20 10h-9a4 4 0 0 0-3.5 2l-1.2 2" /></>,
    home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M9 20v-6h6v6" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
    more: <><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" /></>,
  }
  return <svg {...common}>{icons[name] || icons.grid}</svg>
}

export function Brand() {
  return <div className="brand" aria-label="Roomie home"><span className="brand-mark"><span>R</span></span><span className="brand-name">Roomie</span></div>
}

export function Avatar({ initials, color = 'purple', small = false, photoUrl = null }) {
  const [failedPhotoUrl, setFailedPhotoUrl] = useState(null)
  return <span className={`avatar avatar-${color} ${small ? 'avatar-small' : ''}`}><span className="avatar-initials">{initials}</span>{photoUrl && failedPhotoUrl !== photoUrl && <img src={photoUrl} alt="" onError={() => setFailedPhotoUrl(photoUrl)} />}</span>
}

export function PageHeader({ eyebrow, title, description, action, onAction }) {
  return <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>{action && <button className="primary-button" onClick={onAction} disabled={action.disabled}>{action.icon && <Icon name={action.icon} size={17} />}{action.label}</button>}</div>
}
