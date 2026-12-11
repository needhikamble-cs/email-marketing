import { listCampaigns, type CampaignStatus } from './campaigns'
import { listCategories } from './categories'
import { col } from './db'
import { istDayKey } from './format'
import type { MessageDoc } from './messages'
import { EMPTY_STATS, statsFor } from './reports'
import { rates } from './reportRates'

/**
 * Everything the Dashboard shows, computed live from the same collections as the rest of the app
 * (campaigns, messages, contacts, lists, templates, categories). Nothing is stored or invented.
 *
 * Rates follow the Reports rules: each is "recipients out of messages ACCEPTED by the mail server
 * (Sent)", counting each recipient once. A message belongs to the day it was sent (IST).
 */

const DAY = 86_400_000
const IST = '+05:30'

export interface DashRange {
  /** First day, IST, YYYY-MM-DD. */
  from: string
  /** Last day, IST, YYYY-MM-DD (inclusive). */
  to: string
}

export interface Kpi {
  value: number
  /** Same measure for the period just before this one. */
  previous: number
  /** Daily values across the range, for the small trend line. */
  spark: number[]
}

export interface DashboardData {
  range: DashRange
  days: string[]
  hasSends: boolean
  /** Messages sent in the period just before this one (0 = nothing to compare with). */
  previousSent: number
  kpis: {
    campaigns: Kpi
    contacts: Kpi & { newInRange: number; growthPct: number | null }
    openRate: Kpi
    clickRate: Kpi
    bounceRate: Kpi
  }
  performance: { days: string[]; openRate: (number | null)[]; clickRate: (number | null)[]; sent: number[] }
  audience: { newContacts: number; previous: number; daily: number[] }
  deliverability: { rate: number | null; sent: number; delivered: number; bounced: number; failed: number }
  /** Counts for the engagement funnel. Each recipient is counted once. */
  engagement: { sent: number; delivered: number; opened: number; clicked: number; bounced: number }
  recentCampaigns: {
    id: string
    name: string
    status: CampaignStatus
    openRate: number | null
    sentOn?: string
    recipients: number
  }[]
  topTopics: { id: string; name: string; contacts: number; share: number }[]
  totalContacts: number
  activity: { id: string; kind: 'campaign' | 'template' | 'list' | 'unsubscribe' | 'bounce'; text: string; at: string; href: string }[]
}

export function parseRange(params: URLSearchParams, now = new Date()): DashRange {
  const from = params.get('from')
  const to = params.get('to')
  const isKey = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
  const today = istDayKey(now)
  if (isKey(from) && isKey(to)) {
    let a = from
    let b = to > today ? today : to
    if (a > b) [a, b] = [b, a]
    const span = (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY
    if (span > 730) a = new Date(Date.parse(`${b}T00:00:00Z`) - 730 * DAY).toISOString().slice(0, 10)
    return { from: a, to: b }
  }
  const n = Math.min(730, Math.max(1, Number(params.get('range')) || 30))
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - (n - 1) * DAY).toISOString().slice(0, 10)
  return { from: start, to: today }
}

const dayList = (r: DashRange): string[] => {
  const out: string[] = []
  for (let t = Date.parse(`${r.from}T00:00:00Z`); t <= Date.parse(`${r.to}T00:00:00Z`); t += DAY) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

const startOf = (key: string) => new Date(`${key}T00:00:00${IST}`)
const endOf = (key: string) => new Date(startOf(key).getTime() + DAY)

const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : null)

interface Totals {
  sent: number
  failed: number
  opened: number
  clicked: number
  bounced: number
  delivered: number
}

const sumIf = (cond: unknown) => ({ $sum: { $cond: [cond, 1, 0] } })

async function messageTotals(start: Date, end: Date, byDay: boolean) {
  const messages = await col<MessageDoc>('messages')
  const accepted = { $eq: ['$status', 'sent'] }
  const bounced = { $ifNull: ['$bounce', false] }
  const clicked = { $gt: ['$clickCount', 0] }
  const opened = { $or: [{ $gt: ['$openCount', 0] }, clicked] }
  const rows = await messages
    .aggregate<{ _id: string | null } & Totals>([
      { $match: { campaignId: { $exists: true }, sentAt: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: byDay ? { $dateToString: { format: '%Y-%m-%d', date: '$sentAt', timezone: 'Asia/Kolkata' } } : null,
          sent: sumIf(accepted),
          failed: sumIf({ $eq: ['$status', 'failed'] }),
          opened: sumIf({ $and: [accepted, opened] }),
          clicked: sumIf({ $and: [accepted, clicked] }),
          bounced: sumIf({ $and: [accepted, bounced] }),
          delivered: sumIf({ $and: [accepted, { $not: [bounced] }] }),
        },
      },
    ])
    .toArray()
  return rows
}

const zero: Totals = { sent: 0, failed: 0, opened: 0, clicked: 0, bounced: 0, delivered: 0 }

async function countByDay(coll: string, field: string, start: Date, end: Date): Promise<Map<string, number>> {
  const rows = await (await col<Record<string, unknown>>(coll))
    .aggregate<{ _id: string; n: number }>([
      { $match: { [field]: { $gte: start.toISOString(), $lt: end.toISOString() } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: { $dateFromString: { dateString: `$${field}`, onError: null, onNull: null } }, timezone: 'Asia/Kolkata' } },
          n: { $sum: 1 },
        },
      },
    ])
    .toArray()
  return new Map(rows.filter((r) => r._id).map((r) => [r._id, r.n]))
}

export async function buildDashboard(range: DashRange): Promise<DashboardData> {
  const days = dayList(range)
  const start = startOf(range.from)
  const end = endOf(range.to)
  const span = end.getTime() - start.getTime()
  const prevStart = new Date(start.getTime() - span)

  const [cur, prev, campaigns, categories, newByDay] = await Promise.all([
    messageTotals(start, end, true),
    messageTotals(prevStart, start, false),
    listCampaigns(),
    listCategories(),
    countByDay('contacts', 'createdAt', start, end),
  ])
  const contactsColl = await col<Record<string, unknown>>('contacts')
  const [totalContacts, newPrev] = await Promise.all([
    contactsColl.countDocuments({}),
    contactsColl.countDocuments({ createdAt: { $gte: prevStart.toISOString(), $lt: start.toISOString() } }),
  ])

  // --- messages -> daily + totals
  const byDay = new Map(cur.map((r) => [r._id as string, r]))
  const day = (d: string): Totals => byDay.get(d) ?? zero
  const totals = days.reduce<Totals>(
    (a, d) => {
      const t = day(d)
      return { sent: a.sent + t.sent, failed: a.failed + t.failed, opened: a.opened + t.opened, clicked: a.clicked + t.clicked, bounced: a.bounced + t.bounced, delivered: a.delivered + t.delivered }
    },
    { ...zero },
  )
  const p = prev[0] ?? zero

  const openSeries = days.map((d) => pct(day(d).opened, day(d).sent))
  const clickSeries = days.map((d) => pct(day(d).clicked, day(d).sent))
  const carry = (arr: (number | null)[]) => {
    let last = 0
    return arr.map((v) => (last = v ?? last))
  }
  const bounceDaily = days.map((d) => pct(day(d).bounced, day(d).sent))

  // --- campaigns
  const sentCampaigns = campaigns.filter((c) => c.status !== 'draft')
  const when = (c: (typeof campaigns)[number]) => new Date(c.startedAt ?? c.updatedAt).getTime()
  const inRange = sentCampaigns.filter((c) => when(c) >= start.getTime() && when(c) < end.getTime())
  const inPrev = sentCampaigns.filter((c) => when(c) >= prevStart.getTime() && when(c) < start.getTime())
  const campaignsPerDay = days.map((d) => inRange.filter((c) => istDayKey(new Date(when(c))) === d).length)

  // --- contacts
  const newContacts = days.reduce((a, d) => a + (newByDay.get(d) ?? 0), 0)
  const dailyNew = days.map((d) => newByDay.get(d) ?? 0)
  const before = totalContacts - newContacts
  let run = before
  const cumulative = dailyNew.map((n) => (run += n))

  // --- recent campaigns (all statuses, newest first)
  const recent = [...campaigns].sort((a, b) => new Date(b.startedAt ?? b.updatedAt).getTime() - new Date(a.startedAt ?? a.updatedAt).getTime()).slice(0, 5)
  const stats = await statsFor(recent.filter((c) => c.status !== 'draft').map((c) => c.id))

  // --- topics
  const topTopics = categories
    .filter((c) => c.contactCount > 0)
    .sort((a, b) => b.contactCount - a.contactCount)
    .slice(0, 5)
    .map((c) => ({ id: c.id, name: c.name, contacts: c.contactCount, share: totalContacts > 0 ? (c.contactCount / totalContacts) * 100 : 0 }))

  // --- activity
  const activity: DashboardData['activity'] = []
  for (const c of campaigns) {
    const nm = c.name || 'Untitled campaign'
    if (c.finishedAt && (c.status === 'sent' || c.status === 'stopped'))
      activity.push({ id: `c-${c.id}`, kind: 'campaign', text: `Campaign '${nm}' ${c.status === 'sent' ? 'sent' : 'stopped'}`, at: c.finishedAt, href: `/reports/${c.id}` })
  }
  const [tpls, lists, unsubs, bounces] = await Promise.all([
    (await col<{ id: string; name: string; updatedAt?: string; savedAt?: string }>('templates')).find({}, { projection: { id: 1, name: 1, updatedAt: 1, savedAt: 1 } }).sort({ updatedAt: -1 }).limit(4).toArray(),
    (await col<{ id: string; name: string; createdAt: string }>('lists')).find({}, { projection: { id: 1, name: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(4).toArray(),
    (await col<MessageDoc>('messages')).find({ unsubscribedAt: { $exists: true } }, { projection: { token: 1, campaignName: 1, campaignId: 1, unsubscribedAt: 1 } }).sort({ unsubscribedAt: -1 }).limit(3).toArray(),
    (await col<MessageDoc>('messages')).find({ 'bounce.at': { $exists: true } }, { projection: { token: 1, campaignName: 1, campaignId: 1, bounce: 1 } }).sort({ 'bounce.at': -1 }).limit(2).toArray(),
  ])
  for (const t of tpls) {
    const at = t.updatedAt ?? t.savedAt
    if (at) activity.push({ id: `t-${t.id}`, kind: 'template', text: `Template '${t.name}' saved`, at, href: `/templates/${t.id}` })
  }
  for (const l of lists) activity.push({ id: `l-${l.id}`, kind: 'list', text: `List '${l.name}' created`, at: l.createdAt, href: '/contacts/lists' })
  for (const u of unsubs) activity.push({ id: `u-${u.token}`, kind: 'unsubscribe', text: `A recipient unsubscribed from '${u.campaignName}'`, at: new Date(u.unsubscribedAt!).toISOString(), href: u.campaignId ? `/reports/${u.campaignId}` : '/suppression' })
  for (const b of bounces) activity.push({ id: `b-${b.token}`, kind: 'bounce', text: `A ${b.bounce!.type} bounce in '${b.campaignName}'`, at: new Date(b.bounce!.at).toISOString(), href: b.campaignId ? `/reports/${b.campaignId}` : '/reports' })
  activity.sort((a, b) => b.at.localeCompare(a.at))

  const r = rates({ sent: totals.sent, delivered: totals.delivered, opened: totals.opened, clicked: totals.clicked, bounced: totals.bounced, unsubscribed: 0 })
  const rp = rates({ sent: p.sent, delivered: p.delivered, opened: p.opened, clicked: p.clicked, bounced: p.bounced, unsubscribed: 0 })
  const x100 = (v: number | null) => (v == null ? 0 : v * 100)

  return {
    range,
    days,
    hasSends: totals.sent > 0 || sentCampaigns.length > 0,
    previousSent: p.sent,
    kpis: {
      campaigns: { value: inRange.length, previous: inPrev.length, spark: campaignsPerDay },
      contacts: { value: totalContacts, previous: Math.max(0, before - newPrev), spark: cumulative, newInRange: newContacts, growthPct: before > 0 ? (newContacts / before) * 100 : null },
      openRate: { value: x100(r.open), previous: x100(rp.open), spark: carry(openSeries) },
      clickRate: { value: x100(r.click), previous: x100(rp.click), spark: carry(clickSeries) },
      bounceRate: { value: x100(r.bounce), previous: x100(rp.bounce), spark: carry(bounceDaily) },
    },
    performance: { days, openRate: openSeries, clickRate: clickSeries, sent: days.map((d) => day(d).sent) },
    audience: { newContacts, previous: newPrev, daily: dailyNew },
    deliverability: { rate: pct(totals.delivered, totals.sent), sent: totals.sent, delivered: totals.delivered, bounced: totals.bounced, failed: totals.failed },
    engagement: { sent: totals.sent, delivered: totals.delivered, opened: totals.opened, clicked: totals.clicked, bounced: totals.bounced },
    recentCampaigns: recent.map((c) => {
      const s = stats.get(c.id) ?? EMPTY_STATS
      return {
        id: c.id,
        name: c.name || 'Untitled campaign',
        status: c.status,
        openRate: c.status === 'draft' ? null : pct(s.opened, s.sent),
        sentOn: c.startedAt,
        recipients: c.recipientCount,
      }
    }),
    topTopics,
    totalContacts,
    activity: activity.slice(0, 7),
  }
}
