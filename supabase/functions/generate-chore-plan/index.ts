import "@supabase/functions-js/edge-runtime.d.ts"
import { withSupabase } from "@supabase/server"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const skillFileUrl = new URL("./skill/SKILL.md", import.meta.url)

const draftSchema = {
  type: "object",
  additionalProperties: false,
  required: ["status", "assignments", "workload_summary", "conflicts", "unassigned_chores"],
  properties: {
    status: { type: "string", enum: ["DRAFT FOR REVIEW"] },
    assignments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["chore_id", "assignee_id", "due_date", "effort_minutes", "rationale"],
        properties: {
          chore_id: { type: "string" },
          assignee_id: { type: "string" },
          due_date: { type: "string" },
          effort_minutes: { type: "integer" },
          rationale: { type: "string" },
        },
      },
    },
    workload_summary: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["user_id", "assignment_count", "total_minutes"],
        properties: {
          user_id: { type: "string" },
          assignment_count: { type: "integer" },
          total_minutes: { type: "integer" },
        },
      },
    },
    conflicts: { type: "array", items: { type: "string" } },
    unassigned_chores: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["chore_id", "reason"],
        properties: {
          chore_id: { type: "string" },
          reason: { type: "string" },
        },
      },
    },
  },
} as const

type SkillDocument = {
  name: string
  text: string
  hash: string
}

type PlanRequest = {
  household_id?: unknown
  week_start?: unknown
  week_end?: unknown
  history_confirmed_empty?: unknown
}

type DraftOutput = {
  status: "DRAFT FOR REVIEW"
  assignments: Array<{
    chore_id: string
    assignee_id: string
    due_date: string
    effort_minutes: number
    rationale: string
  }>
  workload_summary: Array<{
    user_id: string
    assignment_count: number
    total_minutes: number
  }>
  conflicts: string[]
  unassigned_chores: Array<{ chore_id: string; reason: string }>
}

class RequestError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

function getAdminClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!supabaseUrl || !serviceRoleKey) {
    throw new RequestError(503, "server_database_not_configured", "The server database client is not configured.")
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

async function loadSkill(): Promise<SkillDocument> {
  // This is deliberately inside the request path: every generation request
  // reads the trusted bundled artifact and records its content hash.
  const text = await Deno.readTextFile(skillFileUrl)
  const name = text.match(/^name:\s*([^\n]+)$/m)?.[1]?.trim() ?? "weekly-roommate-chore-scheduling"
  return { name, text, hash: await sha256(text) }
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function extractResponseText(body: Record<string, unknown>) {
  if (typeof body.output_text === "string") return body.output_text

  const output = Array.isArray(body.output) ? body.output : []
  for (const item of output) {
    if (!item || typeof item !== "object") continue
    const content = Array.isArray((item as { content?: unknown[] }).content)
      ? (item as { content: unknown[] }).content
      : []
    for (const part of content) {
      if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
        return (part as { text: string }).text
      }
    }
  }

  throw new RequestError(502, "invalid_model_response", "The model did not return text output.")
}

function parseDraft(value: string): DraftOutput {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new RequestError(502, "invalid_model_json", "The model returned invalid JSON.")
  }

  if (!parsed || typeof parsed !== "object") {
    throw new RequestError(502, "invalid_model_shape", "The model returned an invalid draft shape.")
  }

  const draft = parsed as Partial<DraftOutput>
  if (
    draft.status !== "DRAFT FOR REVIEW" ||
    !Array.isArray(draft.assignments) ||
    !Array.isArray(draft.workload_summary) ||
    !Array.isArray(draft.conflicts) ||
    !Array.isArray(draft.unassigned_chores)
  ) {
    throw new RequestError(502, "invalid_model_shape", "The model returned an incomplete draft.")
  }

  return draft as DraftOutput
}

function missingInputs(
  members: Array<{ user_id: string }>,
  chores: Array<{ id: string }>,
  availability: Array<{ user_id: string }>,
  preferences: Array<{ user_id: string }>,
  assignments: Array<{ id: string }>,
  historyConfirmedEmpty: boolean,
) {
  const missing: string[] = []
  if (members.length === 0) missing.push("Add at least one active roommate to this household.")
  if (chores.length === 0) missing.push("Add at least one active chore with its frequency and estimated effort.")

  const memberIds = new Set(members.map((member) => member.user_id))
  const availabilityIds = new Set(availability.map((entry) => entry.user_id))
  const preferenceIds = new Set(preferences.map((entry) => entry.user_id))
  const missingAvailability = [...memberIds].filter((id) => !availabilityIds.has(id))
  const missingPreferences = [...memberIds].filter((id) => !preferenceIds.has(id))

  if (missingAvailability.length > 0) {
    missing.push("Add at least one availability window for every active roommate.")
  }
  if (missingPreferences.length > 0) {
    missing.push("Record at least one chore preference (including neutral) for every active roommate.")
  }
  if (assignments.length === 0 && !historyConfirmedEmpty) {
    missing.push("Confirm that this household has no previous assignment history, or add its history first.")
  }
  return missing
}

function validateDraftReferences(draft: DraftOutput, chores: Array<{ id: string }>, members: Array<{ user_id: string }>, weekStart: string, weekEnd: string) {
  const choreIds = new Set(chores.map((chore) => chore.id))
  const memberIds = new Set(members.map((member) => member.user_id))

  for (const assignment of draft.assignments) {
    if (!choreIds.has(assignment.chore_id) || !memberIds.has(assignment.assignee_id)) {
      throw new RequestError(502, "invalid_model_reference", "The draft referenced a household member or chore outside the authorized input.")
    }
    if (!isDate(assignment.due_date) || assignment.due_date < weekStart || assignment.due_date > weekEnd) {
      throw new RequestError(502, "invalid_model_date", "The draft contains an assignment outside the requested date range.")
    }
    if (!Number.isInteger(assignment.effort_minutes) || assignment.effort_minutes < 1 || assignment.effort_minutes > 1440) {
      throw new RequestError(502, "invalid_model_effort", "The draft contains an invalid effort estimate.")
    }
  }

  for (const item of draft.unassigned_chores) {
    if (!choreIds.has(item.chore_id)) {
      throw new RequestError(502, "invalid_model_reference", "The draft referenced an unknown unassigned chore.")
    }
  }
}

async function generateDraft(
  skill: SkillDocument,
  model: string,
  context: Record<string, unknown>,
) {
  const apiKey = Deno.env.get("OPENAI_API_KEY")
  if (!apiKey) throw new RequestError(503, "ai_not_configured", "OPENAI_API_KEY is not configured in Supabase Secrets.")

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      instructions: `${skill.text}\n\nRuntime requirements:\n- Output JSON matching the provided schema only.\n- The status must remain DRAFT FOR REVIEW.\n- Use only the supplied household IDs, chore IDs, dates, availability, preferences, and history.\n- Never invent missing facts.`,
      input: JSON.stringify(context),
      text: { format: { type: "json_schema", name: "roomie_chore_plan", strict: true, schema: draftSchema } },
    }),
  })

  if (!response.ok) {
    console.error("AI provider returned an error", response.status)
    throw new RequestError(502, "ai_provider_error", "The AI provider could not generate a draft.")
  }

  const body = await response.json() as Record<string, unknown>
  return parseDraft(extractResponseText(body))
}

const protectedHandler = withSupabase({ auth: "user" }, async (req, ctx) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405)

  let body: PlanRequest
  try {
    body = await req.json() as PlanRequest
  } catch {
    return json({ error: "invalid_json", message: "Send a JSON request body." }, 400)
  }

  if ("skill" in body || "instructions" in body) {
    return json({ error: "skill_must_be_server_loaded", message: "Skill instructions are loaded by the server." }, 400)
  }

  const householdId = body.household_id
  const weekStart = body.week_start
  const weekEnd = body.week_end
  const historyConfirmedEmpty = body.history_confirmed_empty === true

  if (!isUuid(householdId) || !isDate(weekStart) || !isDate(weekEnd) || weekStart > weekEnd) {
    return json({ error: "invalid_request", message: "household_id, week_start, and week_end are required; week_start must be on or before week_end." }, 400)
  }

  const skill = await loadSkill()
  const model = Deno.env.get("OPENAI_MODEL")
  const userId = ctx.userClaims?.id
if (!userId) return json({ error: "unauthorized" }, 401)

  let runId: string | null = null
  let adminSupabase: SupabaseClient | null = null
  try {
    const { data: membership, error: membershipError } = await ctx.supabase
      .from("household_members")
      .select("household_id, role, status")
      .eq("household_id", householdId)
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle()

    if (membershipError) throw membershipError
    if (!membership) return json({ error: "forbidden", message: "You are not an active member of this household." }, 403)

    if (!model) throw new RequestError(503, "ai_not_configured", "OPENAI_MODEL is not configured in Supabase Secrets.")
    const trustedSupabase = getAdminClient()
    adminSupabase = trustedSupabase

    const { data: run, error: runError } = await trustedSupabase
      .from("agent_runs")
      .insert({
        household_id: householdId,
        requested_by: userId,
        status: "started",
        skill_name: skill.name,
        skill_hash: skill.hash,
        model,
        week_start: weekStart,
        week_end: weekEnd,
      })
      .select("id")
      .single()

    if (runError) throw runError
    runId = run.id

    const queries = await Promise.all([
      ctx.supabase.from("household_members").select("user_id, role, status").eq("household_id", householdId).eq("status", "active"),
      ctx.supabase.from("profiles").select("id, display_name, timezone"),
      ctx.supabase.from("chores").select("id, name, description, frequency, estimated_minutes, active").eq("household_id", householdId).eq("active", true),
      ctx.supabase.from("availability").select("user_id, weekday, start_time, end_time, timezone").eq("household_id", householdId),
      ctx.supabase.from("chore_preferences").select("user_id, chore_id, preference, weight, notes").eq("household_id", householdId),
      ctx.supabase.from("chore_assignments").select("id, chore_id, assignee_id, due_date, status, effort_minutes").eq("household_id", householdId).order("due_date", { ascending: false }).limit(500),
    ])

    const queryError = queries.find((query) => query.error)?.error
    if (queryError) throw queryError

    const members = queries[0].data ?? []
    const memberIds = new Set(members.map((member) => member.user_id))
    const profiles = (queries[1].data ?? []).filter((profile) => memberIds.has(profile.id))
    const chores = queries[2].data ?? []
    const availability = queries[3].data ?? []
    const preferences = queries[4].data ?? []
    const assignments = queries[5].data ?? []
    const missing = missingInputs(members, chores, availability, preferences, assignments, historyConfirmedEmpty)

    const inputSummary = {
      member_count: members.length,
      chore_count: chores.length,
      availability_count: availability.length,
      preference_count: preferences.length,
      assignment_history_count: assignments.length,
    }

    if (missing.length > 0) {
      await trustedSupabase.from("agent_runs").update({ status: "needs_input", missing_inputs: missing, input_summary: inputSummary, completed_at: new Date().toISOString() }).eq("id", runId)
      return json({ status: "needs_input", missing_inputs: missing, run_id: runId, skill: { name: skill.name, hash: skill.hash } }, 422)
    }

    const draft = await generateDraft(skill, model, {
      household_id: householdId,
      date_range: { week_start: weekStart, week_end: weekEnd },
      roommates: members.map((member) => ({ ...member, profile: profiles.find((profile) => profile.id === member.user_id) ?? null })),
      chores,
      availability,
      preferences,
      previous_assignments: assignments,
    })
    validateDraftReferences(draft, chores, members, weekStart, weekEnd)

    const { data: plan, error: planError } = await trustedSupabase
      .from("plans")
      .insert({ household_id: householdId, created_by: userId, week_start: weekStart, week_end: weekEnd, status: "draft", skill_name: skill.name, skill_hash: skill.hash, model })
      .select("id, household_id, week_start, week_end, status, skill_name, skill_hash, model, created_at")
      .single()

    if (planError) throw planError

    const planRows = draft.assignments.map((assignment) => ({
      plan_id: plan.id,
      household_id: householdId,
      chore_id: assignment.chore_id,
      assignee_id: assignment.assignee_id,
      due_date: assignment.due_date,
      effort_minutes: assignment.effort_minutes,
      rationale: assignment.rationale,
    }))

    if (planRows.length > 0) {
      const { error: assignmentError } = await trustedSupabase.from("plan_assignments").insert(planRows)
      if (assignmentError) throw assignmentError
    }

    await trustedSupabase.from("agent_runs").update({ status: "succeeded", plan_id: plan.id, input_summary: inputSummary, completed_at: new Date().toISOString() }).eq("id", runId)

    return json({ status: "DRAFT FOR REVIEW", plan, draft, run_id: runId, skill: { name: skill.name, hash: skill.hash } })
  } catch (error) {
    const requestError = error instanceof RequestError ? error : null
    if (runId && adminSupabase) {
      await adminSupabase.from("agent_runs").update({ status: "failed", error_message: requestError?.message ?? "Unexpected generation error", completed_at: new Date().toISOString() }).eq("id", runId)
    }
    if (requestError) return json({ error: requestError.code, message: requestError.message, run_id: runId, skill: { name: skill.name, hash: skill.hash } }, requestError.status)
    console.error("generate-chore-plan failed", error)
    return json({ error: "generation_failed", message: "The draft could not be generated.", run_id: runId }, 500)
  }
})

export default {
  fetch: async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
    return protectedHandler(req)
  },
}
