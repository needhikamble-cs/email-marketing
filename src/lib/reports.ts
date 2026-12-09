import { csvRow } from './csvLog'
import { col } from './db'
import type { EventDoc, MessageDoc } from './messages'
import {
  FILTERS,
  STATUS_LABEL,
  filterQuery,
  primaryStatus,
  type PrimaryStatus,
  type StatusFilter,
} from './reportStatus'

/** Reports are computed live from `messages` and `events`; nothing is pre-aggregated. */

const messages = () => col<MessageDoc>('messages')
const events = () => col<EventDoc>('events')

/**
 * Unique = each recipient counted once (opened, clicked, delivered, bounced, unsubscribed).
 * totalOpens / totalClicks are events: one recipient can add many.
 * Rates are worked out from these in reportRates.ts, always out of `sent`.
 */
export interface CampaignStats {
  /** Recipients the app tried: accepted + failed. (Skipped rows were never attempted.) */
  attempted: number
  /** Accepted by the recipient's mail server. */
  sent: number
  failed: number
  skipped: number
  /** Accepted and not bounced. A later bounce takes the message out of this count. */
  delivered: number
  /** Of the delivered: how many also have a delivery receipt from the mail system. */
  receipts: number
  /** Of the delivered: no receipt and no open or click yet to back it up. */
  unconfirmed: number
  /** Handed on by the mail system, which promised no delivery report. Informational. */
  relayed: number
  bounced: number
  hardBounced: number
  softBounced: number
  opened: number
  clicked: number
  unsubscribed: number
  unopened: number
  totalOpens: number
  totalClicks: number
}

const sumIf = (cond: unknown) => ({ $sum: { $cond: [cond, 1, 0] } })

/** Counts per campaign, using the same rules as reportStatus.flags(). */
export async function statsFor(campaignIds?: string[]): Promise<Map<string, CampaignStats>> {
  const accepted = { $eq: ['$status', 'sent'] }
  const noBounce = { $not: [{ $ifNull: ['$bounce', false] }] }
  const clicked = { $gt: ['$clickCount', 0] }
  const opened = { $or: [{ $gt: ['$openCount', 0] }, clicked] }
  const receipt = { $ifNull: ['$deliveredAt', false] }
  const delivered = { $and: [accepted, noBounce] }

  const rows = await (await messages())
    .aggregate<{ _id: string } & Record<string, number>>([
      ...(campaignIds ? [{ $match: { campaignId: { $in: campaignIds } } }] : [{ $match: { campaignId: { $exists: true } } }]),
      {
        $group: {
          _id: '$campaignId',
          sent: sumIf(accepted),
          failed: sumIf({ $eq: ['$status', 'failed'] }),
          skipped: sumIf({ $eq: ['$status', 'skipped'] }),
          bounced: sumIf({ $ifNull: ['$bounce', false] }),
          hardBounced: sumIf({ $eq: ['$bounce.type', 'hard'] }),
          softBounced: sumIf({ $eq: ['$bounce.type', 'soft'] }),
          opened: sumIf(opened),
          clicked: sumIf(clicked),
          unsubscribed: sumIf({ $ifNull: ['$unsubscribedAt', false] }),
          unopened: sumIf({ $and: [accepted, noBounce, { $not: [opened] }] }),
          delivered: sumIf(delivered),
          receipts: sumIf({ $and: [accepted, noBounce, receipt] }),
          unconfirmed: sumIf({ $and: [delivered, { $not: [receipt] }, { $not: [opened] }] }),
          relayed: sumIf({ $and: [accepted, noBounce, { $ifNull: ['$relayedAt', false] }, { $not: [receipt] }] }),
          totalOpens: { $sum: '$openCount' },
          totalClicks: { $sum: '$clickCount' },
        },
      },
    ])
    .toArray()

  const out = new Map<string, CampaignStats>()
  for (const r of rows) {
    out.set(r._id, {
      attempted: r.sent + r.failed,
      sent: r.sent,
      failed: r.failed,
      skipped: r.skipped,
      delivered: r.delivered,
      receipts: r.receipts,
      unconfirmed: r.unconfirmed,
      relayed: r.relayed,
      bounced: r.bounced,
      hardBounced: r.hardBounced,
      softBounced: r.softBounced,
      opened: r.opened,
      clicked: r.clicked,
      unsubscribed: r.unsubscribed,
      unopened: r.unopened,
      totalOpens: r.totalOpens,
      totalClicks: r.totalClicks,
    })
  }
  return out
}

export const EMPTY_STATS: CampaignStats = {
  attempted: 0, sent: 0, failed: 0, skipped: 0, delivered: 0, receipts: 0, unconfirmed: 0, relayed: 0, bounced: 0, hardBounced: 0,
  softBounced: 0, opened: 0, clicked: 0, unsubscribed: 0, unopened: 0, totalOpens: 0, totalClicks: 0,
}

export interface TimelineBucket {
  /** Local (IST) hour like 2026-12-07T14:00, or a day like 2026-12-07. */
  t: string
  opens: number
  clicks: number
}

/** Opens and clicks over time. Hourly for short campaigns, daily once it spans more than 4 days. */
export async function timeline(campaignId: string): Promise<{ unit: 'hour' | 'day'; buckets: TimelineBucket[] }> {
  const rows = await (await events())
    .aggregate<{ _id: { t: string; type: string }; n: number }>([
      { $match: { campaignId, type: { $in: ['open', 'click'] }, bot: { $ne: true } } },
      {
        $group: {
          _id: {
            t: { $dateToString: { format: '%Y-%m-%dT%H:00', date: '$at', timezone: 'Asia/Kolkata' } },
            type: '$type',
          },
          n: { $sum: 1 },
        },
      },
    ])
    .toArray()

  const hourly = new Map<string, TimelineBucket>()
  for (const r of rows) {
    const b = hourly.get(r._id.t) ?? { t: r._id.t, opens: 0, clicks: 0 }
    if (r._id.type === 'open') b.opens += r.n
    else b.clicks += r.n
    hourly.set(r._id.t, b)
  }
  const sorted = [...hourly.values()].sort((a, b) => a.t.localeCompare(b.t))
  if (sorted.length === 0) return { unit: 'hour', buckets: [] }

  const spanHours = (Date.parse(sorted[sorted.length - 1].t) - Date.parse(sorted[0].t)) / 3_600_000
  if (spanHours <= 96) return { unit: 'hour', buckets: sorted }

  const daily = new Map<string, TimelineBucket>()
  for (const b of sorted) {
    const day = b.t.slice(0, 10)
    const d = daily.get(day) ?? { t: day, opens: 0, clicks: 0 }
    d.opens += b.opens
    d.clicks += b.clicks
    daily.set(day, d)
  }
  return { unit: 'day', buckets: [...daily.values()] }
}

export async function topLinks(campaignId: string, limit = 10): Promise<{ url: string; clicks: number; people: number }[]> {
  const rows = await (await events())
    .aggregate<{ _id: string; clicks: number; people: string[] }>([
      { $match: { campaignId, type: 'click', bot: { $ne: true } } },
      { $group: { _id: '$url', clicks: { $sum: 1 }, people: { $addToSet: '$token' } } },
      { $sort: { clicks: -1 } },
      { $limit: limit },
    ])
    .toArray()
  return rows.map((r) => ({ url: r._id, clicks: r.clicks, people: r.people.length }))
}

/** Opens and clicks left out of the numbers because they came from mail scanners or crawlers. */
export async function ignoredHits(campaignId: string): Promise<{ opens: number; clicks: number }> {
  const rows = await (await events())
    .aggregate<{ _id: string; n: number }>([
      { $match: { campaignId, bot: true } },
      { $group: { _id: '$type', n: { $sum: 1 } } },
    ])
    .toArray()
  const n = (t: string) => rows.find((r) => r._id === t)?.n ?? 0
  return { opens: n('open'), clicks: n('click') }
}

export interface RecipientRow {
  email: string
  rowNumber: number
  status: PrimaryStatus
  statusLabel: string
  opens: number
  clicks: number
  sentAt?: string
  deliveredAt?: string
  lastActivity?: string
  detail: string
}

function toRow(m: MessageDoc): RecipientRow {
  const status = primaryStatus(m)
  const last = [m.deliveredAt, m.lastOpenAt, m.lastClickAt, m.unsubscribedAt, m.bounce?.at].filter(Boolean) as Date[]
  const lastActivity = last.length ? new Date(Math.max(...last.map((d) => new Date(d).getTime()))).toISOString() : undefined
  const detail = m.bounce
    ? `${m.bounce.code ? `${m.bounce.code} — ` : ''}${m.bounce.reason}${m.bounce.suppressed ? ' (added to do-not-send)' : ''}`
    : m.error ||
      (status === 'accepted'
        ? m.relayedAt
          ? 'Handed to the recipient mail server; no delivery receipt expected'
          : 'Accepted by the mail server; no delivery receipt yet'
        : '')
  return {
    email: m.email,
    rowNumber: m.rowNumber,
    status,
    statusLabel: STATUS_LABEL[status],
    opens: m.openCount ?? 0,
    clicks: m.clickCount ?? 0,
    sentAt: m.sentAt ? new Date(m.sentAt).toISOString() : undefined,
    deliveredAt: m.deliveredAt ? new Date(m.deliveredAt).toISOString() : undefined,
    lastActivity,
    detail,
  }
}

export function parseFilter(raw: string | null): StatusFilter {
  return (FILTERS as string[]).includes(raw ?? '') ? (raw as StatusFilter) : 'all'
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function recipientQuery(campaignId: string, filter: StatusFilter, q?: string) {
  const query: Record<string, unknown> = { campaignId, ...filterQuery(filter) }
  const text = q?.trim()
  if (text) query.email = { $regex: escapeRegex(text), $options: 'i' }
  return { query }
}

export async function queryRecipients(opts: {
  campaignId: string
  filter: StatusFilter
  q?: string
  page?: number
  pageSize?: number
}) {
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 50))
  const page = Math.max(1, opts.page ?? 1)
  const { query } = recipientQuery(opts.campaignId, opts.filter, opts.q)
  const coll = await messages()
  const [total, docs] = await Promise.all([
    coll.countDocuments(query),
    coll.find(query, { projection: { _id: 0 } }).sort({ rowNumber: 1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
  ])
  return { total, page, pageSize, recipients: docs.map((m) => toRow(m)) }
}

const fmtIst = (d?: string) =>
  d
    ? new Date(d).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).replace(/,/g, '').replace(/ (\d{2}:\d{2})$/, ' $1')
    : ''

/** CSV for Excel: UTF-8 with BOM, DD-Mon-YYYY dates. */
export async function recipientsCsv(campaignId: string, filter: StatusFilter, q?: string): Promise<string> {
  const { query } = recipientQuery(campaignId, filter, q)
  const docs = await (await messages()).find(query, { projection: { _id: 0 } }).sort({ rowNumber: 1 }).toArray()
  let csv = '\uFEFF' + csvRow(['Row', 'Email', 'Status', 'Opens', 'Clicks', 'Sent At', 'Delivered At', 'Last Activity', 'Detail'])
  for (const m of docs) {
    const r = toRow(m)
    csv += csvRow([r.rowNumber, r.email, r.statusLabel, r.opens, r.clicks, fmtIst(r.sentAt), fmtIst(r.deliveredAt), fmtIst(r.lastActivity), r.detail])
  }
  return csv
}
