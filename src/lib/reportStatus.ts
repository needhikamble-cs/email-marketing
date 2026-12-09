/**
 * How a recipient's tracking record is turned into report statuses.
 * Pure, so the rules are tested offline and used identically everywhere.
 *
 * "Sent" (status 'sent') means the recipient's mail server ACCEPTED the message.
 *
 * "Delivered" (the rule chosen by the business) = accepted and NOT bounced. If a bounce
 * is later read from the mailbox, the message stops counting as Delivered. A delivery
 * receipt (DSN) or an open/click is extra proof; it is tracked as "confirmed" but is not
 * required. Time passing is never used.
 */

export interface TrackedMessage {
  status: 'pending' | 'sent' | 'failed' | 'skipped'
  sentAt?: Date | string
  deliveredAt?: Date | string
  openCount?: number
  clickCount?: number
  unsubscribedAt?: Date | string
  bounce?: { type: 'hard' | 'soft' } | null
}

export interface MessageFlags {
  accepted: boolean
  failed: boolean
  skipped: boolean
  bounced: boolean
  hardBounced: boolean
  softBounced: boolean
  opened: boolean
  clicked: boolean
  unsubscribed: boolean
  /** A delivery receipt arrived from the mail system. */
  receipt: boolean
  delivered: boolean
  /** Delivered, but no receipt or open/click yet to back it up. */
  unconfirmed: boolean
  unopened: boolean
}

export type PrimaryStatus =
  | 'unsubscribed'
  | 'bounced-hard'
  | 'bounced-soft'
  | 'clicked'
  | 'opened'
  | 'delivered'
  | 'accepted'
  | 'failed'
  | 'skipped'
  | 'pending'

export function flags(m: TrackedMessage): MessageFlags {
  const accepted = m.status === 'sent'
  const bounced = Boolean(m.bounce)
  const clicked = (m.clickCount ?? 0) > 0
  // A click proves the mail arrived and was read, even if the pixel was blocked.
  const opened = (m.openCount ?? 0) > 0 || clicked
  const receipt = Boolean(m.deliveredAt)
  const delivered = accepted && !bounced
  return {
    accepted,
    failed: m.status === 'failed',
    skipped: m.status === 'skipped',
    bounced,
    hardBounced: m.bounce?.type === 'hard',
    softBounced: m.bounce?.type === 'soft',
    opened,
    clicked,
    unsubscribed: Boolean(m.unsubscribedAt),
    receipt,
    delivered,
    unconfirmed: delivered && !receipt && !opened,
    unopened: accepted && !bounced && !opened,
  }
}

export function primaryStatus(m: TrackedMessage): PrimaryStatus {
  const f = flags(m)
  if (f.unsubscribed) return 'unsubscribed'
  if (f.hardBounced) return 'bounced-hard'
  if (f.softBounced) return 'bounced-soft'
  if (f.clicked) return 'clicked'
  if (f.opened) return 'opened'
  if (f.delivered) return 'delivered'
  if (f.accepted) return 'accepted'
  if (f.failed) return 'failed'
  if (f.skipped) return 'skipped'
  return 'pending'
}

export const STATUS_LABEL: Record<PrimaryStatus, string> = {
  unsubscribed: 'Unsubscribed',
  'bounced-hard': 'Bounced (hard)',
  'bounced-soft': 'Bounced (soft)',
  clicked: 'Clicked',
  opened: 'Opened',
  delivered: 'Delivered',
  accepted: 'Accepted',
  failed: 'Failed',
  skipped: 'Skipped',
  pending: 'Pending',
}

export type StatusFilter =
  | 'all'
  | 'sent'
  | 'delivered'
  | 'unconfirmed'
  | 'bounced'
  | 'hard'
  | 'soft'
  | 'unopened'
  | 'opened'
  | 'clicked'
  | 'unsubscribed'
  | 'failed'
  | 'skipped'

export const FILTERS: StatusFilter[] = [
  'all', 'sent', 'delivered', 'unconfirmed', 'bounced', 'hard', 'soft', 'unopened', 'opened', 'clicked', 'unsubscribed', 'failed', 'skipped',
]

/** Mongo query for each filter. Mirrors flags() above. */
export function filterQuery(filter: StatusFilter): Record<string, unknown> {
  const engaged = [{ openCount: { $gt: 0 } }, { clickCount: { $gt: 0 } }]
  switch (filter) {
    case 'sent':
      return { status: 'sent' }
    case 'failed':
      return { status: 'failed' }
    case 'skipped':
      return { status: 'skipped' }
    case 'bounced':
      return { bounce: { $exists: true } }
    case 'hard':
      return { 'bounce.type': 'hard' }
    case 'soft':
      return { 'bounce.type': 'soft' }
    case 'opened':
      return { $or: engaged }
    case 'clicked':
      return { clickCount: { $gt: 0 } }
    case 'unsubscribed':
      return { unsubscribedAt: { $exists: true } }
    case 'unopened':
      return { status: 'sent', bounce: { $exists: false }, openCount: 0, clickCount: 0 }
    case 'delivered':
      return { status: 'sent', bounce: { $exists: false } }
    case 'unconfirmed':
      return {
        status: 'sent',
        bounce: { $exists: false },
        deliveredAt: { $exists: false },
        openCount: { $not: { $gt: 0 } },
        clickCount: { $not: { $gt: 0 } },
      }
    default:
      return {}
  }
}
