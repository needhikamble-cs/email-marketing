import { col } from './db'
import { addSuppression } from './suppression'
import { isLikelyScanner } from './trackingBots'

/**
 * One document per recipient per send (`messages`), plus a log of every open,
 * click, unsubscribe and bounce (`events`) for the charts.
 *
 * `token` is the unguessable id carried in that recipient's tracking and
 * unsubscribe links. It is the only thing the public endpoints trust.
 */

export interface BounceRecord {
  type: 'hard' | 'soft'
  code?: string
  reason: string
  at: Date
  /** The address was added to the do-not-send list because of this bounce. */
  suppressed: boolean
}

export interface MessageDoc {
  token: string
  campaignId?: string
  campaignName: string
  runId: string
  rowNumber: number
  email: string
  status: 'pending' | 'sent' | 'failed' | 'skipped'
  error?: string
  /** SMTP Message-ID, e.g. <abc@envirocare.co.in>. Bounce emails quote it. */
  messageId?: string
  createdAt: Date
  sentAt?: Date
  /** A delivery receipt (DSN) came back from the mail system. NOT set merely because the server accepted the mail. */
  deliveredAt?: Date
  /** The mail system handed the message to another server and said it would not report further. */
  relayedAt?: Date
  openCount: number
  firstOpenAt?: Date
  lastOpenAt?: Date
  clickCount: number
  firstClickAt?: Date
  lastClickAt?: Date
  unsubscribedAt?: Date
  /** How the unsubscribe arrived: the page button, or the mail client's own one-click button. */
  unsubscribeSource?: 'page' | 'one-click'
  bounce?: BounceRecord
}

export interface EventDoc {
  campaignId?: string
  token: string
  type: 'open' | 'click' | 'unsubscribe' | 'bounce' | 'delivered'
  at: Date
  url?: string
  userAgent?: string
  /** A mail scanner / crawler, not a person. Stored for the record, never counted. */
  bot?: boolean
}

const messages = () => col<MessageDoc>('messages')
const events = () => col<EventDoc>('events')

export async function insertMessages(docs: MessageDoc[]) {
  if (docs.length === 0) return
  const coll = await messages()
  for (let i = 0; i < docs.length; i += 1000) await coll.insertMany(docs.slice(i, i + 1000))
}

export async function markMessageSent(token: string, messageId: string | undefined, at: Date) {
  await (await messages()).updateOne({ token }, { $set: { status: 'sent', messageId, sentAt: at } })
}

export async function markMessageFailed(token: string, error: string) {
  await (await messages()).updateOne({ token }, { $set: { status: 'failed', error } })
}

export async function getMessage(token: string): Promise<MessageDoc | null> {
  return (await messages()).findOne({ token }, { projection: { _id: 0 } })
}

/**
 * Appends to the event log. One-off events (delivered, unsubscribe, bounce) are
 * protected by a unique index, so a repeat is silently dropped instead of counted twice.
 */
async function log(
  m: Pick<MessageDoc, 'token' | 'campaignId'>,
  type: EventDoc['type'],
  url?: string,
  at = new Date(),
  extra: Partial<Pick<EventDoc, 'userAgent' | 'bot'>> = {},
) {
  try {
    await (await events()).insertOne({ campaignId: m.campaignId, token: m.token, type, at, url, ...extra })
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err
  }
}

/** Two hits from one recipient closer together than this are one event (double fetch, double click). */
const REPEAT_WINDOW_MS = 5_000

export type HitResult = 'counted' | 'repeat' | 'scanner' | 'unknown'

/**
 * Records an open. Counted once per recipient for "unique" (openCount > 0) and
 * again for "total" (openCount), except that a repeat within a few seconds is
 * ignored and anything that looks like a machine is logged but not counted.
 */
export async function recordOpen(token: string, userAgent?: string): Promise<HitResult> {
  const coll = await messages()
  const m = await coll.findOne({ token }, { projection: { token: 1, campaignId: 1 } })
  if (!m) return 'unknown'
  const now = new Date()
  if (isLikelyScanner(userAgent)) {
    await log(m, 'open', undefined, now, { userAgent: userAgent?.slice(0, 200), bot: true })
    return 'scanner'
  }
  const res = await coll.updateOne(
    { token, $or: [{ lastOpenAt: { $exists: false } }, { lastOpenAt: { $lt: new Date(now.getTime() - REPEAT_WINDOW_MS) } }] },
    { $inc: { openCount: 1 }, $set: { lastOpenAt: now }, $min: { firstOpenAt: now } },
  )
  if (res.modifiedCount === 0) return 'repeat'
  await log(m, 'open', undefined, now, { userAgent: userAgent?.slice(0, 200) })
  return 'counted'
}

export async function recordClick(token: string, url: string, userAgent?: string): Promise<HitResult> {
  const coll = await messages()
  const m = await coll.findOne({ token }, { projection: { token: 1, campaignId: 1 } })
  if (!m) return 'unknown'
  const now = new Date()
  if (isLikelyScanner(userAgent)) {
    await log(m, 'click', url, now, { userAgent: userAgent?.slice(0, 200), bot: true })
    return 'scanner'
  }
  const res = await coll.updateOne(
    { token, $or: [{ lastClickAt: { $exists: false } }, { lastClickAt: { $lt: new Date(now.getTime() - REPEAT_WINDOW_MS) } }] },
    { $inc: { clickCount: 1 }, $set: { lastClickAt: now }, $min: { firstClickAt: now } },
  )
  if (res.modifiedCount === 0) return 'repeat'
  await log(m, 'click', url, now, { userAgent: userAgent?.slice(0, 200) })
  return 'counted'
}

/** A delivery receipt arrived. Returns false if this message already had one (no double counting). */
export async function setDelivered(token: string, at: Date): Promise<boolean> {
  const res = await (await messages()).findOneAndUpdate(
    { token, deliveredAt: { $exists: false } },
    { $set: { deliveredAt: at } },
    { projection: { token: 1, campaignId: 1 } },
  )
  if (!res) return false
  await log(res, 'delivered', undefined, at)
  return true
}

/** "Relayed": handed on, no delivery report promised. Recorded, but NOT treated as delivered. */
export async function setRelayed(token: string, at: Date): Promise<boolean> {
  const res = await (await messages()).updateOne({ token, relayedAt: { $exists: false } }, { $set: { relayedAt: at } })
  return res.modifiedCount > 0
}

// --- Unsubscribe -------------------------------------------------------------

/** Unsubscribe links stop working this many days after the send. 0 = never. */
export function unsubscribeLinkDays(): number {
  const raw = process.env.UNSUBSCRIBE_LINK_DAYS
  if (raw === undefined || raw.trim() === '') return 365
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : 365
}

export type UnsubscribeState = 'invalid' | 'expired' | 'already' | 'active'

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,64}$/

/** What an unsubscribe link currently is. Read-only: looking never changes anything. */
export async function lookupUnsubscribe(
  token: string,
  now = new Date(),
): Promise<{ state: UnsubscribeState; email?: string }> {
  if (!TOKEN_SHAPE.test(token)) return { state: 'invalid' }
  const m = await getMessage(token)
  if (!m) return { state: 'invalid' }
  if (m.unsubscribedAt) return { state: 'already', email: m.email }
  const days = unsubscribeLinkDays()
  if (days > 0 && now.getTime() - new Date(m.createdAt).getTime() > days * 86_400_000) {
    return { state: 'expired', email: m.email }
  }
  return { state: 'active', email: m.email }
}

/**
 * Honours an unsubscribe request: marks the message and adds the address to the
 * do-not-send list, so every future campaign skips it. Safe to call twice.
 */
export type UnsubscribeOutcome =
  | { outcome: 'done' | 'already'; email: string }
  | { outcome: 'invalid' | 'expired' }

export async function recordUnsubscribe(
  token: string,
  source: 'page' | 'one-click' = 'page',
): Promise<UnsubscribeOutcome> {
  const look = await lookupUnsubscribe(token)
  if (look.state === 'invalid' || look.state === 'expired') return { outcome: look.state }
  const email = look.email as string

  const coll = await messages()
  const now = new Date()
  // Atomic: of two simultaneous requests only one sees "not yet unsubscribed".
  const first = await coll.findOneAndUpdate(
    { token, unsubscribedAt: { $exists: false } },
    { $set: { unsubscribedAt: now, unsubscribeSource: source } },
    { projection: { token: 1, campaignId: 1, campaignName: 1 } },
  )
  if (first) await log(first, 'unsubscribe', undefined, now)

  // Always (re)assert the do-not-send entry, so every future campaign skips this address.
  const campaignName = first?.campaignName ?? (await getMessage(token))?.campaignName ?? ''
  await addSuppression([email], `Unsubscribed via campaign "${campaignName}"`)
  if (first) {
    // Mark the person's contacts, in every saved list, so the Contacts screens show the status.
    await (await col<{ email: string }>('contacts')).updateMany(
      { email: email.toLowerCase() },
      { $set: { subscriptionStatus: 'unsubscribed', unsubscribedAt: now.toISOString() } },
    )
  }
  return { outcome: first ? 'done' : 'already', email }
}

/** Stores a bounce on a message. Returns false if it already had one (no double counting). */
export async function setBounce(token: string, bounce: BounceRecord): Promise<boolean> {
  const coll = await messages()
  const res = await coll.findOneAndUpdate(
    { token, bounce: { $exists: false } },
    { $set: { bounce } },
    { projection: { token: 1, campaignId: 1 } },
  )
  if (!res) return false
  await log(res, 'bounce', undefined, bounce.at)
  return true
}

export async function findByMessageIds(ids: string[]): Promise<MessageDoc[]> {
  if (ids.length === 0) return []
  return (await messages()).find({ messageId: { $in: ids } }, { projection: { _id: 0 } }).toArray()
}

export async function findByTokens(tokens: string[]): Promise<MessageDoc[]> {
  if (tokens.length === 0) return []
  return (await messages()).find({ token: { $in: tokens } }, { projection: { _id: 0 } }).toArray()
}

/** Fallback: the most recent accepted, un-bounced message to this address since `since`. */
export async function findRecentByEmail(email: string, since: Date): Promise<MessageDoc | null> {
  return (await messages())
    .find({ email: email.toLowerCase(), status: 'sent', bounce: { $exists: false }, sentAt: { $gte: since } }, { projection: { _id: 0 } })
    .sort({ sentAt: -1 })
    .limit(1)
    .next()
}
