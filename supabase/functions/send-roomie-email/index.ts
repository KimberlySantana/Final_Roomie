import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { approvalPayloadHash, canApproveProposal, canSendApprovedProposal, canonicalRecipients, existingDeliveryAction, resendResponseAction, sha256 } from "./approvalPayload.js"
import { canManageReminder, relatedChoreName, reminderFingerprint, reminderSource } from "./reminderPolicy.js"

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
  const kind = input.kind === "approved_schedule" ? "approved_schedule" : input.kind === "chore_assignments" ? "chore_assignments" : input.kind === "chore_reminder" ? "chore_reminder" : null
  const action = input.action
  if (!householdId || !kind || !["prepare", "approve", "reject", "send", ...(kind === "chore_reminder" ? ["resume", "save"] : [])].includes(String(action))) {
    return reply({ message: "Household, email type, and valid action are required." }, 400)
  }
  const { data: membership } = await admin.from("household_members").select("role").eq("household_id", householdId).eq("user_id", user.id).eq("status", "active").maybeSingle()
  if (!membership) return reply({ message: "Active household membership required." }, 403)
  const isAdmin = ["owner", "admin"].includes(membership.role)
  const proposalId = typeof input.proposal_id === "string" ? input.proposal_id : ""
  let proposal: { id: string; kind: string; source_key: string; source_fingerprint: string | null; status: string; payload_hash: string; created_by: string; subject: string; message: string } | null = null
  if (action !== "prepare") {
    if (!proposalId) return reply({ message: "A server-created proposal is required." }, 400)
    const { data, error } = await admin.from("email_approval_proposals")
      .select("id,kind,source_key,source_fingerprint,status,payload_hash,created_by,subject,message")
      .eq("id", proposalId).eq("household_id", householdId).maybeSingle()
    if (error || !data || data.kind !== kind) return reply({ message: "Email proposal not found." }, 404)
    proposal = data
  }
  if (kind === "chore_reminder" ? !canManageReminder(membership.role, String(action), proposal, user.id) : !isAdmin) {
    return reply({ message: "Only household owners and admins can approve or send emails." }, 403)
  }
  if (action === "reject") {
    const { data: rejected, error } = await admin.from("email_approval_proposals").update({ status: "rejected", rejected_by: user.id, rejected_at: new Date().toISOString() })
      .eq("id", proposalId).eq("household_id", householdId).in("status", isAdmin ? ["draft", "pending", "approved"] : ["draft", "pending"]).select("id").maybeSingle()
    if (error || !rejected) return reply({ message: "This proposal can no longer be rejected." }, 409)
    return reply({ status: "rejected" })
  }

  let sourceKey = ""
  let contentLines: string[] = []
  let defaultSubject = ""
  let sourceFingerprint: string | null = null
  let reminderRecipient: string | null = null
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
  } else if (kind === "chore_reminder") {
    const assignmentId = typeof input.assignment_id === "string" ? input.assignment_id : ""
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assignmentId)) {
      return reply({ message: "A valid chore assignment is required." }, 400)
    }
    const { data: assignment, error } = await admin.from("chore_assignments")
      .select("id,chore_id,assignee_id,due_date,status,chores(name)")
      .eq("id", assignmentId).eq("household_id", householdId).maybeSingle()
    if (error) return reply({ message: "Could not load the chore assignment." }, 500)
    const source = reminderSource(assignment, new Date().toISOString().slice(0, 10))
    if (!source || !assignment) return reply({ message: "Only open assigned chores can receive reminders." }, 409)
    const { data: recipient, error: memberError } = await admin.from("household_members").select("user_id")
      .eq("household_id", householdId).eq("user_id", assignment.assignee_id).eq("status", "active").maybeSingle()
    if (memberError || !recipient) return reply({ message: "The assigned roommate is no longer active." }, 409)
    reminderRecipient = recipient.user_id
    sourceKey = source.sourceKey
    sourceFingerprint = await reminderFingerprint(source)
    contentLines = [`A friendly reminder about ${relatedChoreName(assignment.chores)}, due ${assignment.due_date}.`,
      "If you need help or a swap, feel free to check in with the household."]
    defaultSubject = `Roomie ${source.phase} reminder · ${relatedChoreName(assignment.chores)}`.slice(0, 180)
  } else {
    const { data: rows, error } = await admin.from("chore_assignments").select("id,chore_id,assignee_id,due_date,chores(name)").eq("household_id", householdId).eq("status", "assigned").order("due_date")
    if (error) return reply({ message: "Could not load chore assignments." }, 500)
    const { data: authUsers, error: usersError } = await admin.auth.admin.listUsers({ perPage: 1000 })
    if (usersError) return reply({ message: "Could not load household member details." }, 500)
    const emailById = new Map((authUsers.users || []).map((person) => [person.id, person.email || "Roommate"]))
    contentLines = (rows || []).map((row) => `${relatedChoreName(row.chores)} — ${emailById.get(row.assignee_id) || "Roommate"} — due ${row.due_date}`)
    sourceKey = `assignments:${(rows || []).map((row) => row.id).sort().join(",")}`
    defaultSubject = "Roomie chore assignments and due dates"
  }
  if (!contentLines.length) return reply({ message: "There are no assignments to include." }, 409)

  const { data: memberRows, error: memberError } = await admin.from("household_members").select("user_id").eq("household_id", householdId).eq("status", "active")
  if (memberError) return reply({ message: "Could not load household members." }, 500)
  const memberIds = new Set((memberRows || []).map((row) => row.user_id))
  let allRecipients: Array<{ id: string; email: string }>
  if (reminderRecipient) {
    const { data, error } = await admin.auth.admin.getUserById(reminderRecipient)
    if (error || !data.user?.email) return reply({ message: "The assigned roommate has no available email address." }, 409)
    allRecipients = [{ id: data.user.id, email: data.user.email }]
  } else {
    const { data: authUsers, error: authUsersError } = await admin.auth.admin.listUsers({ perPage: 1000 })
    if (authUsersError) return reply({ message: "Could not load household member emails." }, 500)
    allRecipients = canonicalRecipients((authUsers.users || []).filter((person) => memberIds.has(person.id) && person.email).map((person) => ({ id: person.id, email: person.email! })))
  }
  const requestedIds = Array.isArray(input.recipient_ids) ? [...new Set(input.recipient_ids.filter((id): id is string => typeof id === "string"))] : allRecipients.map((person) => person.id)
  if (requestedIds.some((id) => !allRecipients.some((person) => person.id === id)) || (reminderRecipient && requestedIds.length !== 1)) {
    return reply({ message: "Recipients must match the permitted household members." }, 403)
  }
  const recipients = canonicalRecipients(allRecipients.filter((person) => requestedIds.includes(person.id)))
  if (!recipients.length) return reply({ message: "Select at least one household member with an email address." }, 409)
  const recipientIds = recipients.map((recipient) => recipient.id)
  const subject = typeof input.subject === "string" ? input.subject.trim().slice(0, 180) : defaultSubject
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 12000)
    : kind === "chore_reminder" ? `Hi,\n\n${contentLines.join("\n\n")}\n\nThanks for helping keep the household running.\nRoomie`
    : `Here is your household update:\n\n${contentLines.join("\n")}`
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
    if (kind === "chore_reminder") {
      const { data: existing, error: existingError } = await admin.from("email_approval_proposals").select("id")
        .eq("household_id", householdId).eq("kind", kind).eq("source_key", sourceKey)
        .in("status", ["pending", "approved", "sending", "sent"]).limit(1)
      if (existingError) return reply({ message: "Could not check existing reminders." }, 500)
      if (existing?.length || ["sent", "sending"].includes(previousDelivery?.status || "")) {
        return reply({ message: "A reminder for this chore and due-status phase already exists. Review the existing proposal." }, 409)
      }
    }
    const initialStatus = kind === "chore_reminder" ? "draft" : "pending"
    const { data: proposal, error } = await admin.from("email_approval_proposals").insert({
      household_id: householdId, kind, source_key: sourceKey, status: initialStatus,
      source_fingerprint: sourceFingerprint,
      recipient_ids: recipientIds, recipients, subject, message, payload_hash: payloadHash, created_by: user.id,
    }).select("id").single()
    if (error?.code === "23505" && kind === "chore_reminder") {
      return reply({ message: "A reminder for this chore and due-status phase already exists. Ask a household admin to review it." }, 409)
    }
    if (error) return reply({ message: "Could not create the email proposal." }, 500)
    const prior = previousDelivery ? {
      status: previousDelivery.status,
      failure_confirmed: previousDelivery.failure_confirmed,
      requires_confirmation: previousDelivery.status === "failed" && !previousDelivery.failure_confirmed,
      error_message: previousDelivery.error_message,
    } : null
    return reply({ proposal_id: proposal.id, recipients, subject, message, kind, status: initialStatus, previous_delivery: prior })
  }

  if (!proposal) return reply({ message: "Email proposal not found." }, 404)
  if (proposal.source_key !== sourceKey || (kind === "chore_reminder" && proposal.source_fingerprint !== sourceFingerprint)) {
    return reply({ message: "The source assignment changed. Reject this proposal and prepare a fresh reminder." }, 409)
  }
  if (action === "resume") {
    const prior = previousDelivery ? { status: previousDelivery.status, failure_confirmed: previousDelivery.failure_confirmed,
      requires_confirmation: previousDelivery.status === "failed" && !previousDelivery.failure_confirmed,
      error_message: previousDelivery.error_message } : null
    return reply({ proposal_id: proposalId, recipients, subject: proposal.subject, message: proposal.message,
      kind, status: proposal.status, previous_delivery: prior })
  }
  if (action === "save") {
    const { data: saved, error } = await admin.from("email_approval_proposals").update({
      status: "pending", recipient_ids: recipientIds, recipients, subject, message, payload_hash: payloadHash,
      approved_by: null, approved_at: null,
    }).eq("id", proposalId).eq("household_id", householdId)
      .in("status", isAdmin ? ["draft", "pending", "approved", "failed"] : ["draft", "pending"]).select("id").maybeSingle()
    if (error || !saved) return reply({ message: "This reminder can no longer be edited." }, 409)
    return reply({ status: "pending", proposal_id: proposalId })
  }

  if (action === "approve") {
    if (!canApproveProposal(proposal.status) && !(kind === "chore_reminder" && proposal.status === "draft" && proposal.created_by === user.id)) {
      return reply({ message: "This proposal is rejected, already sent, or has an uncertain delivery status and cannot be approved again." }, 409)
    }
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
    }).eq("id", proposalId).eq("household_id", householdId)
      .in("status", kind === "chore_reminder" ? ["draft", "pending", "approved", "failed"] : ["pending", "approved", "failed"]).select("id").maybeSingle()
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
