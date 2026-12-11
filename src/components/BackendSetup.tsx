import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient'

type HouseholdSummary = {
  household_id: string
  role: string
  status: string
  households: { name: string } | { name: string }[] | null
}

function householdName(value: HouseholdSummary['households']) {
  return Array.isArray(value) ? value[0]?.name ?? 'Unnamed household' : value?.name ?? 'Unnamed household'
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

export default function BackendSetup() {
  const [session, setSession] = useState<Session | null>(null)
  const [authMode, setAuthMode] = useState<'sign-in' | 'sign-up' | 'forgot-password' | 'reset-password'>('sign-in')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [householdInput, setHouseholdInput] = useState('')
  const [households, setHouseholds] = useState<HouseholdSummary[]>([])
  const [selectedHouseholdId, setSelectedHouseholdId] = useState('')
  const [weekStart, setWeekStart] = useState('')
  const [weekEnd, setWeekEnd] = useState('')
  const [historyConfirmedEmpty, setHistoryConfirmedEmpty] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [isBusy, setIsBusy] = useState(false)

  function isRecoveryUrl() {
    const searchParams = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    return searchParams.get('reset-password') === '1' || hashParams.get('type') === 'recovery'
  }

  useEffect(() => {
    if (!supabase) return

    let isMounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return
      setSession(data.session)
      if (isRecoveryUrl()) {
        setAuthMode('reset-password')
        setMessage('Recovery link accepted. Choose a new password.')
      }
    })

    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (!nextSession) setHouseholds([])
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('reset-password')
        setMessage('Recovery link accepted. Choose a new password.')
        setErrorMessage('')
      }
    })

    return () => {
      isMounted = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (session) void loadHouseholds()
  }, [session])

  async function loadHouseholds() {
    if (!supabase) return

    const { data, error } = await supabase
      .from('household_members')
      .select('household_id, role, status, households(name)')
      .order('joined_at', { ascending: true })

    if (error) {
      setErrorMessage(error.message)
      return
    }

    const nextHouseholds = (data ?? []) as HouseholdSummary[]
    setHouseholds(nextHouseholds)
    setSelectedHouseholdId((current) => current || nextHouseholds[0]?.household_id || '')
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return

    setIsBusy(true)
    setMessage('')
    setErrorMessage('')

    try {
      if (authMode === 'sign-up') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: displayName.trim() } },
        })

        if (error) throw error
        setMessage(
          data.session
            ? 'Account created and signed in.'
            : 'Account created. Check your email if confirmation is enabled, then sign in.',
        )
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })

        if (error) throw error
        setMessage('Signed in successfully.')
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function handlePasswordResetRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return

    setIsBusy(true)
    setMessage('')
    setErrorMessage('')

    try {
      const redirectTo = `${window.location.origin}/?reset-password=1`
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
      if (error) throw error
      setMessage('If that email belongs to a Roomie account, a password-reset link is on its way.')
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function handlePasswordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return

    if (newPassword.length < 6) {
      setErrorMessage('Your new password must be at least 6 characters.')
      return
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('The new password and confirmation do not match.')
      return
    }

    setIsBusy(true)
    setMessage('')
    setErrorMessage('')

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      setNewPassword('')
      setConfirmPassword('')
      setAuthMode('sign-in')
      setMessage('Your password was updated successfully. You are signed in.')
      window.history.replaceState({}, document.title, window.location.pathname)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function handleCreateHousehold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return

    setIsBusy(true)
    setMessage('')
    setErrorMessage('')

    try {
      const { data, error } = await supabase.rpc('create_household', {
        household_name: householdInput.trim(),
      })

      if (error) throw error

      const created = Array.isArray(data) ? data[0] : data
      setHouseholdInput('')
      setMessage(`${created?.name ?? 'Household'} created. You are the owner.`)
      await loadHouseholds()
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function handleSignOut() {
    if (!supabase) return
    setIsBusy(true)
    const { error } = await supabase.auth.signOut()
    if (error) setErrorMessage(error.message)
    else {
      setAuthMode('sign-in')
      setMessage('Signed out.')
    }
    setIsBusy(false)
  }

  async function handleGenerateDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return

    setIsBusy(true)
    setMessage('')
    setErrorMessage('')

    try {
      const { data, error } = await supabase.functions.invoke('generate-chore-plan', {
        body: {
          household_id: selectedHouseholdId,
          week_start: weekStart,
          week_end: weekEnd,
          history_confirmed_empty: historyConfirmedEmpty,
        },
      })

      if (error) throw error
      if (data?.status === 'needs_input') {
        setMessage(`Before generating: ${(data.missing_inputs ?? []).join(' ')}`)
      } else {
        setMessage(`Draft created for review. Skill hash: ${data?.skill?.hash ?? 'recorded server-side'}`)
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <section className="backend-section" id="connection">
      <div className="section-heading backend-section-heading">
        <div>
          <p className="eyebrow">Backend connection</p>
          <h2>Test the Roomie foundation</h2>
        </div>
        <span className={`connection-badge ${isSupabaseConfigured ? 'connected' : 'demo'}`}>
          <span className="connection-dot"></span>
          {isSupabaseConfigured ? 'Supabase ready' : 'Demo mode'}
        </span>
      </div>

      <div className="backend-card">
        {!isSupabaseConfigured ? (
          <div className="backend-empty-state">
            <h3>Add local Supabase settings to test sign-in</h3>
            <p>
              Copy <code>.env.example</code> to <code>.env.local</code> and add the publishable key from Supabase Dashboard → Connect. The key stays local and is ignored by Git.
            </p>
          </div>
        ) : authMode === 'reset-password' ? (
          <div className="auth-layout">
            <div className="auth-copy">
              <p className="eyebrow">Password recovery</p>
              <h3>Choose a new password</h3>
              <p>Your recovery link is active. Set a new password for your Roomie account.</p>
            </div>
            <form className="auth-form" onSubmit={handlePasswordUpdate}>
              <label>
                New password
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  autoComplete="new-password"
                  required
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Enter it again"
                  minLength={6}
                  autoComplete="new-password"
                  required
                />
              </label>
              <button className="primary-button" type="submit" disabled={isBusy}>
                {isBusy ? 'Updating…' : 'Update password'}
              </button>
            </form>
          </div>
        ) : session ? (
          <div className="signed-in-layout">
            <div className="signed-in-copy">
              <p className="eyebrow">Signed in</p>
              <h3>{session.user.email}</h3>
              <p>Your household data is filtered by the active membership policies.</p>
              <button className="quiet-button backend-signout" type="button" onClick={handleSignOut} disabled={isBusy}>
                Sign out
              </button>
            </div>
            <div className="household-test-panel">
              <p className="eyebrow">Household test</p>
              <form className="inline-form" onSubmit={handleCreateHousehold}>
                <label htmlFor="household-name">Create a household</label>
                <div className="input-button-row">
                  <input
                    id="household-name"
                    value={householdInput}
                    onChange={(event) => setHouseholdInput(event.target.value)}
                    placeholder="Apartment 4B"
                    maxLength={80}
                    required
                  />
                  <button className="primary-button" type="submit" disabled={isBusy}>
                    {isBusy ? 'Saving…' : 'Create'}
                  </button>
                </div>
              </form>
              <div className="household-results" aria-live="polite">
                <p className="results-label">Your households</p>
                {households.length === 0 ? (
                  <p className="empty-result">None yet. Create your first one above.</p>
                ) : (
                  households.map((household) => (
                    <div className="household-result" key={household.household_id}>
                      <span>{householdName(household.households)}</span>
                      <span>{household.role}</span>
                    </div>
                  ))
                )}
              </div>
              <form className="draft-test-panel" onSubmit={handleGenerateDraft}>
                <p className="eyebrow">Draft generator test</p>
                <label htmlFor="plan-household">Household</label>
                <select id="plan-household" value={selectedHouseholdId} onChange={(event) => setSelectedHouseholdId(event.target.value)} required>
                  <option value="" disabled>Select a household</option>
                  {households.map((household) => (
                    <option key={household.household_id} value={household.household_id}>{householdName(household.households)}</option>
                  ))}
                </select>
                <div className="date-input-row">
                  <label>
                    Week starts
                    <input type="date" value={weekStart} onChange={(event) => setWeekStart(event.target.value)} required />
                  </label>
                  <label>
                    Week ends
                    <input type="date" value={weekEnd} onChange={(event) => setWeekEnd(event.target.value)} required />
                  </label>
                </div>
                <label className="checkbox-label">
                  <input type="checkbox" checked={historyConfirmedEmpty} onChange={(event) => setHistoryConfirmedEmpty(event.target.checked)} />
                  Confirm there is no previous assignment history
                </label>
                <button className="secondary-button" type="submit" disabled={isBusy || households.length === 0}>
                  {isBusy ? 'Checking inputs…' : 'Generate draft'} <span aria-hidden="true">→</span>
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="auth-layout">
            <div className="auth-copy">
              <p className="eyebrow">Private by default</p>
              <h3>{authMode === 'forgot-password' ? 'Reset your Roomie password' : authMode === 'sign-in' ? 'Sign in to test your household' : 'Create your Roomie account'}</h3>
              <p>
                {authMode === 'forgot-password'
                  ? 'Enter your account email and we will send a secure password-reset link.'
                  : 'This connects the dashboard to Supabase Auth. No household data is visible until a signed-in user belongs to it.'}
              </p>
              {authMode === 'forgot-password' ? (
                <button
                  className="text-button auth-mode-button"
                  type="button"
                  onClick={() => {
                    setAuthMode('sign-in')
                    setErrorMessage('')
                    setMessage('')
                  }}
                >
                  Back to sign in
                </button>
              ) : (
                <>
                  <button
                    className="text-button auth-mode-button"
                    type="button"
                    onClick={() => {
                      setAuthMode(authMode === 'sign-in' ? 'sign-up' : 'sign-in')
                      setErrorMessage('')
                      setMessage('')
                    }}
                  >
                    {authMode === 'sign-in' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
                  </button>
                  {authMode === 'sign-in' && (
                    <button
                      className="text-button auth-mode-button"
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot-password')
                        setErrorMessage('')
                        setMessage('')
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </>
              )}
            </div>
            {authMode === 'forgot-password' ? (
              <form className="auth-form" onSubmit={handlePasswordResetRequest}>
                <label>
                  Email
                  <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
                </label>
                <button className="primary-button" type="submit" disabled={isBusy}>
                  {isBusy ? 'Sending…' : 'Send reset email'}
                </button>
              </form>
            ) : (
              <form className="auth-form" onSubmit={handleAuthSubmit}>
                {authMode === 'sign-up' && (
                <label>
                  Display name
                  <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Casey" maxLength={80} required />
                </label>
                )}
                <label>
                  Email
                  <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
                </label>
                <label>
                  Password
                  <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" minLength={6} autoComplete={authMode === 'sign-up' ? 'new-password' : 'current-password'} required />
                </label>
                <button className="primary-button" type="submit" disabled={isBusy}>
                  {isBusy ? 'Working…' : authMode === 'sign-in' ? 'Sign in' : 'Create account'}
                </button>
              </form>
            )}
          </div>
        )}

        {message && <p className="backend-message success" role="status">{message}</p>}
        {errorMessage && <p className="backend-message error" role="alert">{errorMessage}</p>}
      </div>
    </section>
  )
}
