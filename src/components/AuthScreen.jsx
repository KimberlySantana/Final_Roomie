import { useState } from 'react'
import { Brand, Icon } from './Shared'
import { chorePresets } from '../data/chorePresets.js'

function AuthShell({ eyebrow, title, description, children, footer }) {
  return <div className="auth-page"><div className="auth-card panel"><Brand /><p className="eyebrow auth-eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="auth-description">{description}</p>}{children}{footer && <div className="auth-footer">{footer}</div>}</div></div>
}

function Message({ message }) {
  if (!message) return null
  return <p className={`auth-message auth-message-${message.tone}`} role={message.tone === 'error' ? 'alert' : 'status'}>{message.text}</p>
}

export function AuthScreen({ supabase, onExploreDemo }) {
  const [mode, setMode] = useState('sign-in')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const signingUp = mode === 'sign-up'

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      if (signingUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: displayName.trim() }, emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
        })
        if (error) throw error
        if (!data.session) setMessage({ tone: 'info', text: 'Check your email and open the confirmation link, then sign in here.' })
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      }
    } catch (error) {
      setMessage({ tone: 'error', text: error.message || 'Something went wrong. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  const switchMode = () => { setMode(signingUp ? 'sign-in' : 'sign-up'); setMessage(null) }

  return <AuthShell
    eyebrow={signingUp ? 'Create your account' : 'Welcome back'}
    title={signingUp ? 'Join Roomie' : 'Sign in to Roomie'}
    description="Share chores fairly with the people you live with."
    footer={<><button type="button" className="text-button" onClick={switchMode}>{signingUp ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>{onExploreDemo && <button type="button" className="text-button" onClick={onExploreDemo}>Explore the demo instead <Icon name="arrow" size={14} /></button>}</>}
  >
    <form className="auth-form" onSubmit={submit}>
      {signingUp && <label className="form-field"><span>Your name</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="e.g. Casey" maxLength={80} required autoComplete="name" /></label>}
      <label className="form-field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
      <label className="form-field"><span>Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} autoComplete={signingUp ? 'new-password' : 'current-password'} /></label>
      <Message message={message} />
      <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Please wait…' : signingUp ? 'Create account' : 'Sign in'} <Icon name="arrow" size={15} /></button>
    </form>
  </AuthShell>
}

export function HouseholdSetup({ onCreate, onJoin, onSignOut, userEmail }) {
  const [householdName, setHouseholdName] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [starterKeys, setStarterKeys] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const run = async (action) => {
    setBusy(true)
    setMessage(null)
    try { await action() } catch (error) { setMessage({ tone: 'error', text: error.message || 'Something went wrong. Try again.' }) } finally { setBusy(false) }
  }

  return <AuthShell
    eyebrow="One more step"
    title="Set up your household"
    description="Start a new household, or join your roommates with the invite code they share with you."
    footer={<><span className="auth-signed-in">Signed in as {userEmail}</span><button type="button" className="text-button" onClick={onSignOut}>Sign out</button></>}
  >
    <form className="auth-form" onSubmit={(event) => { event.preventDefault(); run(() => onCreate(householdName.trim(), starterKeys)) }}>
      <label className="form-field"><span>New household name</span><input value={householdName} onChange={(event) => setHouseholdName(event.target.value)} placeholder="e.g. Sunset House" maxLength={80} required /></label>
      <details>
        <summary>Optional starter chores</summary>
        <p className="auth-description">Choose any to add as unassigned chores. You can edit them later.</p>
        {chorePresets.map((preset) => <label className="planning-confirm" key={preset.key}>
          <input type="checkbox" checked={starterKeys.includes(preset.key)} onChange={(event) => setStarterKeys((keys) =>
            event.target.checked ? [...keys, preset.key] : keys.filter((key) => key !== preset.key))} />
          {preset.title} · {preset.minutes} min weekly
        </label>)}
      </details>
      <button type="submit" className="primary-button" disabled={busy}>Create household <Icon name="plus" size={15} /></button>
    </form>
    <div className="auth-divider"><span>or</span></div>
    <form className="auth-form" onSubmit={(event) => { event.preventDefault(); run(() => onJoin(inviteCode.trim())) }}>
      <label className="form-field"><span>Invite code</span><input value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} placeholder="e.g. 3F9A1C27B0" maxLength={40} required /></label>
      <button type="submit" className="outline-button" disabled={busy}>Join household <Icon name="users" size={15} /></button>
    </form>
    <Message message={message} />
  </AuthShell>
}

export function LoadingScreen({ text = 'Loading your household…' }) {
  return <div className="auth-page"><div className="auth-loading"><span className="loading-spinner" /><strong>{text}</strong></div></div>
}
