import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { approvalPayloadHash, canApproveProposal, canSendApprovedProposal, canonicalRecipients, existingDeliveryAction, resendResponseAction, sha256 } from "./approvalPayload.js"

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return reply({ message: "POST required" }, 405)
  const url = Deno.env.get("SUPABASE_URL")
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  const apiKey = Deno.env.get("RESEND_API_KEY")
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")
  if (!url || !serviceKey || !anonKey) return reply({ message: "Supabase function environment is not configured." }, 503)
  const auth = req.headers.get("Authorization") || ""
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: auth } } })
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user }, error: userError } = await userClient.auth.getUser()
  if (userError || !user) return reply({ message: "Sign in required." }, 401)

  let input: Record<string, unknown>
  try { input = await req.json() } catch { return reply({ message: "Invalid request." }, 400) }
  const householdId = typeof input.household_id === "string" ? input.household_id : ""
  const kind = input.kind === "approved_schedule" ? "approved_schedule" : input.kind === "chore_assignments" ? "chore_assignments" : null
  const action = input.action
  if (!householdId || !kind || !["prepare", "approve", "reject", "send"].includes(String(action))) {
    return reply({ message: "Household, email type, and valid action are required." }, 400)
  }
  const { data: membership } = await admin.from("household_members").select("role").eq("household_id", householdId).eq("user_id", user.id).eq("status", "active").maybeSingle()
  if (!membership || !["owner", "admin"].includes(membership.role)) return reply({ message: "Only household owners and admins can manage email proposals." }, 403)

  let sourceKey = ""
  let contentLines: string[] = []
  let defaultSubject = ""
  if (kind === "approved_schedule") {
    const planId = typeof input.plan_id === "string" ? input.plan_id : ""
    const { data: plan } = await admin.from("plans").select("id, status, week_start").eq("id", planId).eq("household_id", householdId).maybeSingle()
    if (!plan || plan.status !== "approved") return reply({ message: "Only an approved schedule can be emailed." }, 409)
    const { data: assignments, error } = await admin.from("plan_assignments").select("chore_id, assignee_id, due_date").eq("plan_id", plan.id).order("due_date")
    if (error) return reply({ message: "Could not load approved assignments." }, 500)
    const { data: chores, error: choresError } = await admin.from("chores").select("id,name").eq("household_id", householdId)
    if (choresError) return reply({ message: "Could not load chore details." }, 500)
    const names = new Map((chores || []).map((chore) => [chore.id, chore.name]))
    const { data: authUsers, error: usersError } = await admin.auth.admin.listUsers({ perPage: 1000 })
    if (usersError) return reply({ message: "Could not load household member details." }, 500)
    const emailById = new Map((authUsers.users || []).map((person) => [person.id, person.email || "Roommate"]))
    contentLines = assignments.map((assignment) => `${names.get(assignment.chore_id) || "Chore"} — ${emailById.get(assignment.assignee_id) || "Roommate"} — due ${assignment.due_date}`)
    sourceKey = `plan:${plan.id}`
    defaultSubject = `Approved Roomie schedule · ${plan.week_start}`
  } else {
    const { data: rows, error } = await admin.from("chore_assignments").select("id,chore_id,assignee_id,due_date,chores(name)").eq("household_id", householdId).eq("status", "assigned").order("due_date")
    if (error) return reply({ message: "Could not load chore assignments." }, 500)
    const { data: authUsers, error: usersError } = await admin.auth.admin.listUsers({ perPage: 1000 })
    if (usersError) return reply({ message: "Could not load household member details." }, 500)
    const emailById = new Map((authUsers.users || []).map((person) => [person.id, person.email || "Roommate"]))
    contentLines = (rows || []).map((row) => `${row.chores?.name || "Chore"} — ${emailById.get(row.assignee_id) || "Roommate"} — due ${row.due_date}`)
    sourceKey = `assignments:${(rows || []).map((row) => row.id).sort().join(",")}`
    defaultSubject = "Roomie chore assignments and due dates"
  }
  if (!contentLines.length) return reply({ message: "There are no assignments to include." }, 409)

  const { data: memberRows, error: memberError } = await admin.from("household_members").select("user_id").eq("household_id", householdId).eq("status", "active")
  if (memberError) return reply({ message: "Could not load household members." }, 500)
  const memberIds = new Set((memberRows || []).map((row) => row.user_id))
  const { data: authUsers, error: authUsersError } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (authUsersError) return reply({ message: "Could not load household member emails." }, 500)
  const allRecipients = canonicalRecipients((authUsers.users || []).filter((person) => memberIds.has(person.id) && person.email).map((person) => ({ id: person.id, email: person.email! })))
  const requestedIds = Array.isArray(input.recipient_ids) ? [...new Set(input.recipient_ids.filter((id): id is string => typeof id === "string"))] : allRecipients.map((person) => person.id)
  if (requestedIds.some((id) => !allRecipients.some((person) => person.id === id))) return reply({ message: "Recipients must be active members of this household." }, 403)
  const recipients = canonicalRecipients(allRecipients.filter((person) => requestedIds.includes(person.id)))
  if (!recipients.length) return reply({ message: "Select at least one household member with an email address." }, 409)
  const recipientIds = recipients.map((recipient) => recipient.id)
  const subject = typeof input.subject === "string" ? input.subject.trim().slice(0, 180) : defaultSubject
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 12000) : `Here is your household update:\n\n${contentLines.join("\n")}`
  if (!subject || !message) return reply({ message: "Subject and message cannot be empty." }, 400)
  const payloadHash = await approvalPayloadHash({ kind, sourceKey, recipients, subject, message })
  const dedupeKey = `${kind}:${sourceKey}`
  const { data: previousDelivery, error: previousDeliveryError } = await admin.from("email_deliveries")
    .select("status,failure_confirmed,failure_confirmed_by,failure_confirmed_at,error_message")
    .eq("household_id", householdId)
    .eq("dedupe_key", dedupeKey)
    .maybeSingle()
  if (previousDeliveryError) return reply({ message: "Could not verify the previous email delivery status." }, 500)

  if (action === "prepare") {
    const { data: proposal, error } = await admin.from("email_approval_proposals").insert({
      household_id: householdId, kind, source_key: sourceKey, status: "pending",
      recipient_ids: recipientIds, recipients, subject, message, payload_hash: payloadHash, created_by: user.id,
    }).select("id").single()
    if (error) return reply({ message: "Could not create the email proposal." }, 500)
    const prior = previousDelivery ? {
      status: previousDelivery.status,
      failure_confirmed: previousDelivery.failure_confirmed,
      requires_confirmation: previousDelivery.status === "failed" && !previousDelivery.failure_confirmed,
      error_message: previousDelivery.error_message,
    } : null
    return reply({ proposal_id: proposal.id, recipients, subject, message, kind, status: "pending", previous_delivery: prior })
  }

  const proposalId = typeof input.proposal_id === "string" ? input.proposal_id : ""
  if (!proposalId) return reply({ message: "A server-created proposal is required." }, 400)
  const { data: proposal, error: proposalError } = await admin.from("email_approval_proposals").select("id,kind,source_key,status,payload_hash").eq("id", proposalId).eq("household_id", householdId).maybeSingle()
  if (proposalError || !proposal) return reply({ message: "Email proposal not found." }, 404)
  if (proposal.kind !== kind) return reply({ message: "Email proposal type does not match." }, 409)

  if (action === "reject") {
    const { data: rejected, error } = await admin.from("email_approval_proposals").update({ status: "rejected", rejected_by: user.id, rejected_at: new Date().toISOString() }).eq("id", proposalId).eq("household_id", householdId).in("status", ["pending", "approved"]).select("id").maybeSingle()
    if (error || !rejected) return reply({ message: "This proposal can no longer be rejected." }, 409)
    return reply({ status: "rejected" })
  }

  if (proposal.source_key !== sourceKey) return reply({ message: "The source assignments changed. Prepare a new email preview." }, 409)

  if (action === "approve") {
    if (!canApproveProposal(proposal.status)) return reply({ message: "This proposal is rejected, already sent, or has an uncertain delivery status and cannot be approved again." }, 409)
    if (previousDelivery?.status === "sent") return reply({ message: "An email for these assignments was already delivered. Duplicate delivery is blocked." }, 409)
    if (previousDelivery?.status === "sending") return reply({ message: "A previous delivery is still in progress or its result is uncertain. It cannot be approved for retry." }, 409)
    if (previousDelivery?.status === "failed" && !previousDelivery.failure_confirmed) {
      if (input.confirm_failed_delivery !== true) return reply({ message: "Review the previous failed attempt and confirm it was rejected before approving a retry." }, 409)
      const { data: confirmedFailure, error: confirmError } = await admin.from("email_deliveries").update({
        failure_confirmed: true, failure_confirmed_by: user.id, failure_confirmed_at: new Date().toISOString(),
      }).eq("household_id", householdId).eq("dedupe_key", dedupeKey).eq("status", "failed").eq("failure_confirmed", false).select("id").maybeSingle()
      if (confirmError || !confirmedFailure) return reply({ message: "The failed delivery status changed. Prepare a fresh preview and review the delivery status again." }, 409)
    }
    const { data: approved, error } = await admin.from("email_approval_proposals").update({
      status: "approved", recipient_ids: recipientIds, recipients, subject, message,
      payload_hash: payloadHash, approved_by: user.id, approved_at: new Date().toISOString(),
    }).eq("id", proposalId).eq("household_id", householdId).in("status", ["pending", "approved", "failed"]).select("id").maybeSingle()
    if (error || !approved) return reply({ message: "This proposal is rejected or can no longer be approved." }, 409)
    return reply({ status: "approved", proposal_id: proposalId })
  }

  if (action !== "send") return reply({ message: "Choose a valid proposal action." }, 400)
  if (!canSendApprovedProposal(proposal.status, proposal.payload_hash, payloadHash)) {
    return reply({ message: proposal.status === "rejected" ? "This rejected proposal cannot be sent." : "The exact email content and recipients must be approved before sending." }, 409)
  }
  if (!apiKey) return reply({ message: "RESEND_API_KEY is not configured in Supabase Secrets." }, 503)

  const { data: claimed, error: claimError } = await admin.from("email_approval_proposals").update({ status: "sending" }).eq("id", proposalId).eq("household_id", householdId).eq("status", "approved").eq("payload_hash", payloadHash).select("id").maybeSingle()
  if (claimError || !claimed) return reply({ message: "This email is already being sent, was sent, or needs approval again." }, 409)
  const deliveryValues = {
    household_id: householdId,
    dedupe_key: dedupeKey,
    kind,
    status: "sending",
    failure_confirmed: false,
    recipients: recipients.map((recipient) => recipient.email),
    subject,
    requested_by: user.id,
  }
  const { data: inserted, error: insertError } = await admin.from("email_deliveries").insert(deliveryValues).select("id").maybeSingle()
  let deliveryId = inserted?.id as string | undefined

  if (insertError?.code === "23505") {
    const { data: existing, error: existingError } = await admin.from("email_deliveries")
      .select("id,status,failure_confirmed")
      .eq("household_id", householdId)
      .eq("dedupe_key", dedupeKey)
      .maybeSingle()
    if (existingError || !existing) {
      return reply({ message: "Could not verify the previous email delivery. Its status is uncertain; do not retry." }, 409)
    }

    const actionForExisting = existingDeliveryAction(existing.status, existing.failure_confirmed)
    if (actionForExisting === "duplicate") {
      await admin.from("email_approval_proposals").update({ status: "failed" }).eq("id", proposalId).eq("status", "sending")
      return reply({ message: "An email for these assignments was already delivered. Duplicate delivery is blocked." }, 409)
    }
    if (actionForExisting === "uncertain") {
      return reply({ message: "A previous email attempt is still in progress or its result is uncertain. Roomie blocked a retry to avoid duplicate delivery." }, 409)
    }
    if (actionForExisting === "confirm_failure") {
      await admin.from("email_approval_proposals").update({ status: "failed" }).eq("id", proposalId).eq("status", "sending")
      return reply({ message: "The previous attempt is marked failed but has not been confirmed. Prepare a fresh preview, verify the rejection, and approve it again." }, 409)
    }

    const { data: claimedRetry, error: retryError } = await admin.from("email_deliveries").update({
      ...deliveryValues,
      error_message: null,
      resend_id: null,
      sent_at: null,
      failure_confirmed_by: null,
      failure_confirmed_at: null,
    }).eq("id", existing.id).eq("status", "failed").eq("failure_confirmed", true).select("id").maybeSingle()
    if (retryError || !claimedRetry) {
      return reply({ message: "The failed delivery was claimed by another request or its status changed. Prepare and approve the email again before retrying." }, 409)
    }
    deliveryId = claimedRetry.id
  } else if (insertError || !deliveryId) {
    await admin.from("email_approval_proposals").update({ status: "approved" }).eq("id", proposalId).eq("status", "sending")
    return reply({ message: "Could not reserve this email delivery. No email was sent; you can try again." }, 500)
  }

  const idempotencyKey = await sha256(`${kind}:${sourceKey}:${payloadHash}:${deliveryId}:${proposalId}:${crypto.randomUUID()}`)
  let response: Response
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ from: Deno.env.get("RESEND_FROM_EMAIL") || "Roomie <onboarding@resend.dev>", to: recipients.map((recipient) => recipient.email), subject, text: message }),
    })
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Resend did not return a response."
    await admin.from("email_deliveries").update({ error_message: `Delivery status uncertain: ${errorMessage}`.slice(0, 500) }).eq("id", deliveryId).eq("status", "sending")
    return reply({ message: "Resend did not return a response, so delivery status is uncertain. Roomie will not allow a retry until the delivery is reviewed." }, 502)
  }

  let result: Record<string, unknown> = {}
  try {
    const parsed: unknown = await response.json()
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) result = parsed as Record<string, unknown>
  } catch { /* A response without a readable body is not safe to retry. */ }
  const responseAction = resendResponseAction(response.status)
  if (responseAction === "failed") {
    const errorMessage = typeof result.message === "string" ? result.message : `Resend rejected the email (HTTP ${response.status}).`
    const { error: deliveryUpdateError } = await admin.from("email_deliveries").update({ status: "failed", failure_confirmed: true, failure_confirmed_at: new Date().toISOString(), failure_confirmed_by: null, error_message: errorMessage.slice(0, 500) }).eq("id", deliveryId).eq("status", "sending")
    const { error: proposalUpdateError } = await admin.from("email_approval_proposals").update({ status: "failed" }).eq("id", proposalId).eq("status", "sending")
    if (deliveryUpdateError || proposalUpdateError) {
      return reply({ message: "Resend rejected the email, but Roomie could not record the failed attempt reliably. Do not retry until the delivery record is reviewed." }, 502)
    }
    return reply({ message: errorMessage, delivery_status: "failed", retryable: true }, 502)
  }

  if (responseAction === "uncertain" || typeof result.id !== "string") {
    const errorMessage = `Delivery status uncertain: Resend returned HTTP ${response.status} without a confirmed email ID.`
    await admin.from("email_deliveries").update({ error_message: errorMessage }).eq("id", deliveryId).eq("status", "sending")
    return reply({ message: "Resend did not confirm whether this email was accepted. Roomie blocked a retry to prevent a possible duplicate." }, 502)
  }

  const { data: markedSent, error: sentUpdateError } = await admin.from("email_deliveries").update({ status: "sent", failure_confirmed: false, failure_confirmed_by: null, failure_confirmed_at: null, resend_id: result.id, sent_at: new Date().toISOString(), error_message: null }).eq("id", deliveryId).eq("status", "sending").select("id").maybeSingle()
  if (sentUpdateError || !markedSent) {
    return reply({ message: "Resend accepted the email, but Roomie could not confirm the delivery record. Do not retry; the status needs review." }, 502)
  }
  await admin.from("email_approval_proposals").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", proposalId).eq("status", "sending")
  return reply({ status: "sent", recipient_count: recipients.length })
})
