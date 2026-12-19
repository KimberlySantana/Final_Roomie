
import { useCallback, useEffect, useRef, useState } from 'react'
import App from './App.jsx'
import { AuthScreen, HouseholdSetup, LoadingScreen } from './components/AuthScreen.jsx'
import { supabase } from './lib/supabaseClient.js'
import {
  addDays,
  addStarterChores,
  buildLiveNotifications,
  castPlanVote,
  createHousehold,
  deliverRoomieEmail,
  generatePlan,
  joinHousehold,
  loadHouseholdData,
  loadMemberships,
  loadReminderProposals,
  syncAvailability,
  syncChores,
  syncPlan,
  syncPreferences,
  toDateString,
} from './data/liveData.js'
import {
  downloadProfilePhoto,
  removeProfilePhoto,
  uploadProfilePhoto,
} from './services/profilePhotos.js'

const householdStorageKey = 'roomie.activeHousehold'

function LiveApp({
  session,
  household: membership,
  memberships,
  onSelectHousehold,
  onJoinHousehold,
  onSignOut,
  initialNotice,
}) {
  const userId = session.user.id
  const householdId = membership.household_id
  const asOfDate = toDateString(new Date())

  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [status, setStatus] = useState(initialNotice)
  const [generation, setGeneration] = useState({ running: false })
  const [profilePhotoUrls, setProfilePhotoUrls] = useState({})
  const [profilePhotoVersion, setProfilePhotoVersion] = useState(0)

  const queue = useRef(Promise.resolve())
  const loadReminders = useCallback(
    () => loadReminderProposals(supabase, householdId),
    [householdId]
  )

  const reload = useCallback(async () => {
    try {
      setData(await loadHouseholdData(supabase, { householdId, userId, asOfDate }))
      setLoadError('')
    } catch (error) {
      setLoadError(error.message)
    }
  }, [householdId, userId, asOfDate])

  useEffect(() => {
    reload()
  }, [reload])

  const memberIdsKey = data?.household.members.map((member) => member.id).join(',') || ''

  useEffect(() => {
    if (!memberIdsKey) return undefined

    let active = true
    const objectUrls = []
    const memberIds = memberIdsKey.split(',')

    Promise.all(
      memberIds.map(async (memberId) => {
        try {
          const blob = await downloadProfilePhoto(supabase, memberId)
          if (!blob) return [memberId, null]

          const url = URL.createObjectURL(blob)
          objectUrls.push(url)
          return [memberId, url]
        } catch {
          // Keep the initials avatar available if storage is not configured
          // or a photo cannot be read; storage access remains enforced by RLS.
          return [memberId, null]
        }
      })
    ).then((entries) => {
      if (active) {
        setProfilePhotoUrls(Object.fromEntries(entries.filter(([, url]) => url)))
      } else {
        objectUrls.forEach((url) => URL.revokeObjectURL(url))
      }
    })

    return () => {
      active = false
      objectUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [memberIdsKey, profilePhotoVersion])

  // Writes run one at a time; after each one the screen reloads from the
  // database, so what you see is always what was saved.
  const persist = useCallback((work) => {
    queue.current = queue.current.then(async () => {
      setStatus({ tone: 'saving', text: 'Saving…' })

      try {
        await work()
        setStatus({ tone: 'saved', text: 'Saved' })
      } catch (error) {
        setStatus({
          tone: 'error',
          text: error.message || 'Could not save that change.',
        })
      }

      await reload()
    })
  }, [reload])

  const context = {
    householdId,
    userId,
    aiAssignmentAvailable: data?.aiAssignmentAvailable,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  }

  const generate = useCallback(async (historyConfirmedEmpty = false, planning = {}) => {
    setGeneration({ running: true })

    const result = await generatePlan(supabase, {
      householdId,
      weekStart: asOfDate,
      weekEnd: addDays(asOfDate, 6),
      historyConfirmedEmpty,
      ...planning,
    })

    setGeneration({
      running: false,
      missing: result.missing,
      fields: result.fields,
      message: result.ok ? '' : result.message,
    })

    if (result.ok) await reload()
  }, [householdId, asOfDate, reload])

  const refreshPlan = useCallback(async (plan) => {
    const { data: latest, error } = await supabase
      .from('plans')
      .select('id, revision, status')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false })
      .limit(1)

    if (error || !latest?.[0]) return

    if (
      latest[0].id !== plan.id ||
      latest[0].revision !== plan.revision ||
      (latest[0].status === 'approved'
        ? 'approved'
        : latest[0].status === 'rejected'
          ? 'rejected'
          : 'pending') !== plan.status
    ) {
      await reload()
      return
    }

    const { data: votes, error: voteError } = await supabase
      .from('plan_votes')
      .select('voter_id, vote, feedback, updated_at')
      .eq('plan_id', plan.id)
      .eq('revision', plan.revision)
      .order('voter_id')

    if (voteError) return

    setData((current) => {
      if (!current || current.plan.id !== plan.id || current.plan.revision !== plan.revision) {
        return current
      }

      if (JSON.stringify(current.plan.votes) === JSON.stringify(votes)) {
        return current
      }

      return {
        ...current,
        plan: {
          ...current.plan,
          votes,
        },
      }
    })
  }, [householdId, reload])

  if (loadError && !data) {
    return <LoadingScreen text={`Could not load your household: ${loadError}`} />
  }

  if (!data) return <LoadingScreen />

  const isAdmin = data.user.dbRole === 'owner' || data.user.dbRole === 'admin'

  const membersWithPhotos = data.household.members.map((member) => ({
    ...member,
    photoUrl: profilePhotoUrls[member.id] || null,
  }))

  const householdWithPhotos = {
    ...data.household,
    members: membersWithPhotos,
  }

  const userWithPhoto = {
    ...data.user,
    photoUrl: profilePhotoUrls[data.user.id] || null,
  }

  return (
    <App
      key={householdId}
      user={userWithPhoto}
      household={householdWithPhotos}
      chores={data.chores}
      preferences={data.preferences}
      availability={data.availability}
      plan={data.plan}
      asOfDate={asOfDate}
      live={{
        status,
        onDismissStatus: () => setStatus(null),
        isAdmin,
        householdId,
        householdMemberships: memberships,
        onSelectHousehold,
        onJoinHousehold,
        deliverEmail: (payload) => deliverRoomieEmail(supabase, payload),
        preferenceChores: data.preferenceChores,
        fairness: data.fairness,
        historyStart: data.historyStart,
        asOfDate,
        userId,
        votingAvailable: data.votingAvailable,
        aiAssignmentAvailable: data.aiAssignmentAvailable,
        accountabilityAvailable: data.accountabilityAvailable,
        completionEvents: data.completionEvents,
        accountabilityChores: data.accountabilityChores,
        loadReminderProposals: loadReminders,
        notificationStorageKey: `roomie.readNotifications.${userId}.${householdId}`,
        buildNotifications: buildLiveNotifications,
        onSignOut,
        onUploadProfilePhoto: async (file) => {
          await uploadProfilePhoto(supabase, userId, file)
          setProfilePhotoVersion((version) => version + 1)
        },
        onRemoveProfilePhoto: async () => {
          await removeProfilePhoto(supabase, userId)
          setProfilePhotoVersion((version) => version + 1)
        },
        onChoresChange: (previous, next) =>
          persist(() => syncChores(supabase, context, previous, next)),
        onPreferencesChange: (previous, next) =>
          persist(() => syncPreferences(supabase, context, previous, next)),
        onAvailabilityChange: (previous, next) =>
          persist(() => syncAvailability(supabase, context, previous, next, data.availabilityRows)),
        onPlanChange: (previous, next) =>
          persist(() => syncPlan(supabase, previous, next)),
        onVote: (plan, vote, feedback) =>
          persist(() => castPlanVote(supabase, plan, vote, feedback)),
        onRefreshPlan: data.votingAvailable ? refreshPlan : null,
        onGeneratePlan: generate,
        generation,
      }}
    />
  )
}

function SignedIn({ session, onSignOut }) {
  const [memberships, setMemberships] = useState(null)
  const [activeHouseholdId, setActiveHouseholdId] = useState(
    () => localStorage.getItem(householdStorageKey) || ''
  )
  const [error, setError] = useState('')
  const [setupNotice, setSetupNotice] = useState(null)

  const userId = session.user.id

  const refresh = useCallback(async () => {
    try {
      const nextMemberships = await loadMemberships(supabase, userId)

      setMemberships(nextMemberships)
      setError('')

      const savedId = localStorage.getItem(householdStorageKey)
      const selectedId = nextMemberships.some(
        (membership) => membership.household_id === savedId
      )
        ? savedId
        : nextMemberships[0]?.household_id || ''

      setActiveHouseholdId(selectedId)

      if (selectedId) {
        localStorage.setItem(householdStorageKey, selectedId)
      } else {
        localStorage.removeItem(householdStorageKey)
      }

      return nextMemberships
    } catch (loadError) {
      setError(loadError.message)
      return []
    }
  }, [userId])

  useEffect(() => {
    refresh()
  }, [refresh])

  if (error) {
    return <LoadingScreen text={`Could not load your households: ${error}`} />
  }

  if (!memberships) return <LoadingScreen />

  if (memberships.length === 0) {
    return (
      <HouseholdSetup
        userEmail={session.user.email}
        onSignOut={onSignOut}
        onCreate={async (name, starterKeys) => {
          const created = await createHousehold(supabase, name)
          localStorage.setItem(householdStorageKey, created.id)

          if (starterKeys.length) {
            try {
              await addStarterChores(
                supabase,
                created.id,
                userId,
                starterKeys,
                toDateString(new Date())
              )

              setSetupNotice({
                tone: 'saved',
                text: 'Household and starter chores created. Review them on the Chore Board.',
              })
            } catch {
              setSetupNotice({
                tone: 'error',
                text: 'Household created. Starter chores could not be confirmed. Check the Chore Board before adding them.',
              })
            }
          }

          await refresh()
        }}
        onJoin={async (code) => {
          const id = await joinHousehold(supabase, code)
          localStorage.setItem(householdStorageKey, id)
          await refresh()
        }}
      />
    )
  }

  const active =
    memberships.find((membership) => membership.household_id === activeHouseholdId) ||
    memberships[0]

  const selectHousehold = (householdId) => {
    if (!memberships.some((membership) => membership.household_id === householdId)) return

    localStorage.setItem(householdStorageKey, householdId)
    setActiveHouseholdId(householdId)
  }

  const joinAnotherHousehold = async (inviteCode) => {
    const joinedHouseholdId = await joinHousehold(supabase, inviteCode)
    const nextMemberships = await loadMemberships(supabase, userId)

    const joined = nextMemberships.find(
      (membership) => membership.household_id === joinedHouseholdId
    )

    if (!joined) {
      throw new Error(
        'The invite was accepted, but the new household could not be loaded. Please refresh and try again.'
      )
    }

    setMemberships(nextMemberships)
    return joined.households.name
  }

  return (
    <LiveApp
      key={active.household_id}
      session={session}
      household={active}
      memberships={memberships}
      onSelectHousehold={selectHousehold}
      onJoinHousehold={joinAnotherHousehold}
      onSignOut={onSignOut}
      initialNotice={setupNotice}
    />
  )
}

export default function Root() {
  const [demo, setDemo] = useState(!supabase)
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    if (!supabase) return undefined

    supabase.auth.getSession().then(({ data }) => setSession(data.session))

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => setSession(nextSession)
    )

    return () => listener.subscription.unsubscribe()
  }, [])

  if (demo) {
    return <App demoExit={supabase ? () => setDemo(false) : null} />
  }

  if (session === undefined) {
    return <LoadingScreen text="Starting Roomie…" />
  }

  if (!session) {
    return <AuthScreen supabase={supabase} onExploreDemo={() => setDemo(true)} />
  }

  return (
    <SignedIn
      key={session.user.id}
      session={session}
      onSignOut={() => supabase.auth.signOut()}
    />
  )
}
