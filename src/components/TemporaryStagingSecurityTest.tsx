import { useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const TARGET_HOUSEHOLD_NAME = 'Roomie Test House'
const OWN_HOUSEHOLD_NAME = 'Roomie Second Test House'
const TARGET_HOUSEHOLD_STORAGE_KEY = 'roomie.temp.staging.security-test.target-household-id'
const TARGET_OWNER_STORAGE_KEY = 'roomie.temp.staging.security-test.target-owner-id'

type CheckResult = {
  table: string
  rows: number
  error: string | null
}

type CheckSection = {
  label: string
  results: CheckResult[]
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Unexpected diagnostic error.'
}

async function checkTable(table: string, query: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<CheckResult> {
  const { data, error } = await query
  return {
    table,
    rows: data?.length ?? 0,
    error: error?.message ?? null,
  }
}

async function runHouseholdSuite(householdId: string, profileUserId: string): Promise<CheckResult[]> {
  if (!supabase) return []

  const results = await Promise.all([
    checkTable(
      'households',
      supabase
        .from('households')
        .select('id,name,created_by,created_at')
        .eq('id', householdId),
    ),
    checkTable(
      'household_members',
      supabase
        .from('household_members')
        .select('id,household_id,user_id,role,status,joined_at')
        .eq('household_id', householdId),
    ),
    checkTable(
      'profiles',
      supabase
        .from('profiles')
        .select('id,display_name,timezone')
        .eq('id', profileUserId),
    ),
    checkTable(
      'chores',
      supabase
        .from('chores')
        .select('id,household_id,name,description,frequency,estimated_minutes,active,created_by,created_at')
        .eq('household_id', householdId),
    ),
    checkTable(
      'availability',
      supabase
        .from('availability')
        .select('id,household_id,user_id,weekday,start_time,end_time,timezone,created_at')
        .eq('household_id', householdId),
    ),
    checkTable(
      'chore_preferences',
      supabase
        .from('chore_preferences')
        .select('id,household_id,user_id,chore_id,preference,weight,notes,created_at')
        .eq('household_id', householdId),
    ),
    checkTable(
      'plans',
      supabase
        .from('plans')
        .select('id,household_id,created_by,week_start,week_end,status,skill_name,skill_hash,model,created_at,updated_at,reviewed_by,reviewed_at,review_notes')
        .eq('household_id', householdId),
    ),
    checkTable(
      'plan_assignments',
      supabase
        .from('plan_assignments')
        .select('id,plan_id,household_id,chore_id,assignee_id,due_date,effort_minutes,rationale,created_at')
        .eq('household_id', householdId),
    ),
    checkTable(
      'chore_assignments',
      supabase
        .from('chore_assignments')
        .select('id,household_id,chore_id,assignee_id,plan_id,due_date,status,effort_minutes,recorded_by,completed_at,created_at')
        .eq('household_id', householdId),
    ),
    checkTable(
      'agent_runs',
      supabase
        .from('agent_runs')
        .select('id,household_id,requested_by,plan_id,status,skill_name,skill_hash,model,week_start,week_end,input_summary,missing_inputs,error_message,started_at,completed_at')
        .eq('household_id', householdId),
    ),
  ])

  return results
}

function ResultsTable({ section }: { section: CheckSection }) {
  return (
    <div className="security-test-result-group">
      <p className="results-label">{section.label}</p>
      <div className="security-test-table-wrap">
        <table className="security-test-table">
          <thead>
            <tr>
              <th scope="col">Table</th>
              <th scope="col">Rows</th>
              <th scope="col">Error</th>
            </tr>
          </thead>
          <tbody>
            {section.results.map((result) => (
              <tr key={`${section.label}-${result.table}`}>
                <td>{result.table}</td>
                <td>{result.rows}</td>
                <td className={result.error ? 'security-test-error' : 'security-test-ok'}>{result.error ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function TemporaryStagingSecurityTest() {
  const [sections, setSections] = useState<CheckSection[]>([])
  const [isBusy, setIsBusy] = useState(false)
  const [localError, setLocalError] = useState('')

  if (!import.meta.env.DEV) return null

  async function captureAccountOneTarget() {
    if (!supabase) return

    setIsBusy(true)
    setLocalError('')
    setSections([])

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!userData.user) throw new Error('No authenticated user. Sign in as account 1 first.')

      const { data: householdRows, error: householdError } = await supabase
        .from('households')
        .select('id,name,created_by')
        .eq('name', TARGET_HOUSEHOLD_NAME)
        .eq('created_by', userData.user.id)
        .limit(2)

      const captureResults: CheckResult[] = [{
        table: 'households',
        rows: householdRows?.length ?? 0,
        error: householdError?.message ?? null,
      }]

      if (householdError) throw householdError
      if (!householdRows || householdRows.length !== 1) {
        throw new Error('Expected exactly one Roomie Test House owned by the current account.')
      }

      const targetHouseholdId = householdRows[0].id as string
      const { data: ownerRows, error: ownerError } = await supabase
        .from('household_members')
        .select('user_id,role,status')
        .eq('household_id', targetHouseholdId)
        .eq('user_id', userData.user.id)
        .eq('role', 'owner')
        .eq('status', 'active')
        .limit(2)

      captureResults.push({
        table: 'household_members',
        rows: ownerRows?.length ?? 0,
        error: ownerError?.message ?? null,
      })

      if (ownerError) throw ownerError
      if (!ownerRows || ownerRows.length !== 1) {
        throw new Error('The current account is not confirmed as the active owner of Roomie Test House.')
      }

      window.localStorage.setItem(TARGET_HOUSEHOLD_STORAGE_KEY, targetHouseholdId)
      window.localStorage.setItem(TARGET_OWNER_STORAGE_KEY, userData.user.id)
      setSections([{ label: 'Account 1 capture', results: captureResults }])
    } catch (error) {
      setLocalError(errorText(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function runAccountTwoChecks() {
    if (!supabase) return

    setIsBusy(true)
    setLocalError('')
    setSections([])

    try {
      const targetHouseholdId = window.localStorage.getItem(TARGET_HOUSEHOLD_STORAGE_KEY)
      const targetOwnerUserId = window.localStorage.getItem(TARGET_OWNER_STORAGE_KEY)
      if (!targetHouseholdId || !targetOwnerUserId) {
        throw new Error('Capture the target with account 1 before switching to account 2.')
      }

      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!userData.user) throw new Error('No authenticated user. Sign in as account 2 first.')
      if (userData.user.id === targetOwnerUserId) {
        throw new Error('The current session is still account 1. Switch to account 2 before testing.')
      }

      const { data: ownHouseholds, error: ownHouseholdsError } = await supabase
        .from('households')
        .select('id,name,created_by')
        .eq('name', OWN_HOUSEHOLD_NAME)
        .eq('created_by', userData.user.id)
        .limit(2)

      if (ownHouseholdsError) throw ownHouseholdsError
      if (!ownHouseholds || ownHouseholds.length !== 1) {
        throw new Error('Expected exactly one Roomie Second Test House owned by the current account.')
      }

      const ownHouseholdId = ownHouseholds[0].id as string
      const [crossHouseholdResults, ownHouseholdResults] = await Promise.all([
        runHouseholdSuite(targetHouseholdId, targetOwnerUserId),
        runHouseholdSuite(ownHouseholdId, userData.user.id),
      ])

      setSections([
        { label: 'Account 2 cross-household test', results: crossHouseholdResults },
        { label: 'Account 2 positive control', results: ownHouseholdResults },
      ])
    } catch (error) {
      setLocalError(errorText(error))
    } finally {
      setIsBusy(false)
    }
  }

  function clearCapturedTarget() {
    window.localStorage.removeItem(TARGET_HOUSEHOLD_STORAGE_KEY)
    window.localStorage.removeItem(TARGET_OWNER_STORAGE_KEY)
    setSections([])
    setLocalError('')
  }

  return (
    <section className="staging-test-section" id="staging-security-test">
      <div className="section-heading backend-section-heading">
        <div>
          <p className="eyebrow">TEMPORARY STAGING SECURITY TEST</p>
          <h2>Read-only cross-household RLS check</h2>
        </div>
      </div>
      <div className="staging-test-card">
        <p>
          This temporary diagnostic performs SELECT requests only. It displays table names, row counts, and errors; it never displays UUIDs, credentials, tokens, or row contents.
        </p>
        <div className="staging-test-actions">
          <button className="secondary-button" type="button" onClick={captureAccountOneTarget} disabled={isBusy || !supabase}>
            {isBusy ? 'Checking…' : 'Phase 1: Capture account 1 target'}
          </button>
          <button className="secondary-button" type="button" onClick={runAccountTwoChecks} disabled={isBusy || !supabase}>
            {isBusy ? 'Checking…' : 'Phase 2: Test as account 2'}
          </button>
          <button className="text-button" type="button" onClick={clearCapturedTarget} disabled={isBusy}>
            Clear local capture
          </button>
        </div>
        {sections.map((section) => <ResultsTable key={section.label} section={section} />)}
        {localError && <p className="backend-message error" role="alert">{localError}</p>}
      </div>
    </section>
  )
}
