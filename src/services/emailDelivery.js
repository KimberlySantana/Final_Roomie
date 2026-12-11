// Backend integration contract only. Resend credentials and API calls belong in the server.
export const resendEmailDelivery = Object.freeze({
  provider: 'resend',
  channel: 'email',
  status: 'backend-managed',
  enabled: false,
})

export function getEmailDeliveryMetadata(notificationType) {
  return {
    ...resendEmailDelivery,
    templateKey: `roomie-${notificationType}`,
  }
}

// The future backend can use this normalized event when it hands a notification to Resend.
// This function intentionally does not send, queue, or authenticate anything.
export function buildEmailDeliveryEvent({ notification, recipientId }) {
  return {
    provider: resendEmailDelivery.provider,
    channel: resendEmailDelivery.channel,
    notificationId: notification.id,
    notificationType: notification.type,
    templateKey: notification.delivery?.email?.templateKey || `roomie-${notification.type}`,
    recipientId,
    status: 'backend-managed',
  }
}
