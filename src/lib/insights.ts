import { listCampaigns, trackingInfo } from './campaigns'
import { buildDashboard, type DashboardData, type DashRange } from './dashboard'
import { col } from './db'
import { fmtDayKey } from './format'
import type { MessageDoc } from './messages'
import { statsFor } from './reports'

/**
 * The Insights Assistant. It reads the same numbers as the Dashboard and Reports (campaigns,
 * messages, contacts) and turns them into plain-language findings and suggestions.
 *
 * - Everything is worked out on this server from the database. Nothing is sent to any outside service.
 * - It compares your campaigns with your own earlier results. It does not quote industry benchmarks.
 * - Small samples are flagged. A finding based on very few messages says so.
 * - It only suggests. A person decides what to change.
 */

/** Below this many accepted messages a rate is too noisy to rank campaigns or weekdays by. */
const MIN_SAMPLE = 30
const DAY = 86_400_000

export type InsightTone = 'good' | 'watch' | 'tip'

export interface Insight {
  id: string
  tone: InsightTone
  title: string
  detail: string
  href?: string
  hrefLabel?: string
}

export interface InsightsReport {
  generatedAt: string
  range: DashRange
  /** What the findings are based on, shown to the user. */
  basis: { messages: number; campaigns: number }
  headline: string
  insights: Insight[]
  suggestedQuestions: string[]
}

export interface Answer {
  text: string
  bullets: string[]
  links: { label: string; href: string }[]
}

interface CampaignRow {
  id: string
  name: string
  sentOn: string
  sent: number
  openRate: number | null
  clickRate: number | null
  bounceRate: number | null
  unsubscribed: number
  unsubRate: number | null
  hardBounced: number
}

interface Context {
  dash: DashboardData
  /** Campaigns started inside the range, with their own stats. */
  campaigns: CampaignRow[]
  /** Open rate by weekday over the last 180 days (IST). */
  weekdays: { day: string; sent: number; openRate: number }[]
  /** Campaigns in range with tracking switched off, or with no clickable link. */
  noTracking: string[]
  noLinks: string[]
  failed: number
}

const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : null)
const f1 = (n: number | null | undefined) => (n == null ? '—' : `${n.toFixed(1)}%`)
const pts = (n: number) => `${Math.abs(n).toFixed(1)} point${Math.abs(n) >= 1.05 || Math.abs(n) < 0.95 ? 's' : ''}`
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

async function weekdayOpenRates(): Promise<Context['weekdays']> {
  const since = new Date(Date.now() - 180 * DAY)
  const accepted = { $eq: ['$status', 'sent'] }
  const clicked = { $gt: ['$clickCount', 0] }
  const opened = { $or: [{ $gt: ['$openCount', 0] }, clicked] }
  const rows = await (await col<MessageDoc>('messages'))
    .aggregate<{ _id: number; sent: number; opened: number }>([
      { $match: { campaignId: { $exists: true }, status: 'sent', sentAt: { $gte: since } } },
      {
        $group: {
          _id: { $dayOfWeek: { date: '$sentAt', timezone: 'Asia/Kolkata' } },
          sent: { $sum: { $cond: [accepted, 1, 0] } },
          opened: { $sum: { $cond: [{ $and: [accepted, opened] }, 1, 0] } },
        },
      },
    ])
    .toArray()
  return rows.filter((r) => r.sent > 0).map((r) => ({ day: WEEKDAY[r._id - 1], sent: r.sent, openRate: (r.opened / r.sent) * 100 }))
}

async function loadContext(range: DashRange): Promise<Context> {
  const dash = await buildDashboard(range)
  const from = new Date(`${range.from}T00:00:00+05:30`).getTime()
  const to = new Date(`${range.to}T00:00:00+05:30`).getTime() + DAY
  const all = (await listCampaigns()).filter((c) => c.status !== 'draft')
  const inRange = all.filter((c) => {
    const t = new Date(c.startedAt ?? c.updatedAt).getTime()
    return t >= from && t < to
  })
  const ids = inRange.map((c) => c.id)
  const [stats, tracking, weekdays] = await Promise.all([statsFor(ids), trackingInfo(ids), weekdayOpenRates()])

  const campaigns: CampaignRow[] = inRange.map((c) => {
    const s = stats.get(c.id)
    const sent = s?.sent ?? 0
    return {
      id: c.id,
      name: c.name || 'Untitled campaign',
      sentOn: (c.startedAt ?? c.updatedAt).slice(0, 10),
      sent,
      openRate: pct(s?.opened ?? 0, sent),
      clickRate: pct(s?.clicked ?? 0, sent),
      bounceRate: pct(s?.bounced ?? 0, sent),
      unsubscribed: s?.unsubscribed ?? 0,
      unsubRate: pct(s?.unsubscribed ?? 0, sent),
      hardBounced: s?.hardBounced ?? 0,
    }
  })
  return {
    dash,
    campaigns,
    weekdays,
    noTracking: inRange.filter((c) => tracking.get(c.id)?.trackingOn === false).map((c) => c.name || 'Untitled campaign'),
    noLinks: inRange.filter((c) => tracking.get(c.id) && tracking.get(c.id)!.clickableLinks === 0).map((c) => c.name || 'Untitled campaign'),
    failed: dash.deliverability.failed,
  }
}

const rankable = (c: CampaignRow) => c.sent >= MIN_SAMPLE && c.openRate != null

function bestWeekday(ctx: Context) {
  const usable = ctx.weekdays.filter((w) => w.sent >= MIN_SAMPLE)
  if (usable.length < 2) return null
  const sorted = [...usable].sort((a, b) => b.openRate - a.openRate)
  return { best: sorted[0], worst: sorted[sorted.length - 1], count: usable.length }
}

function findings(ctx: Context): Insight[] {
  const { dash } = ctx
  const k = dash.kpis
  const out: Insight[] = []
  const sent = dash.deliverability.sent

  if (!dash.hasSends) {
    return [
      {
        id: 'first',
        tone: 'tip',
        title: 'Send your first campaign',
        detail: 'There are no sent campaigns yet, so there is nothing to analyse. After the first send, this panel will show how it performed and what to try next.',
        href: '/campaigns/new',
        hrefLabel: 'Create a campaign',
      },
    ]
  }
  if (sent === 0) {
    out.push({ id: 'quiet', tone: 'watch', title: 'No messages sent in this period', detail: 'Pick a longer date range to see results, or send a campaign.', href: '/campaigns/new', hrefLabel: 'Create a campaign' })
  }

  // movement against the previous period (needs sends in both)
  if (sent > 0 && dash.previousSent > 0) {
    const dOpen = k.openRate.value - k.openRate.previous
    if (Math.abs(dOpen) >= 2) {
      out.push({
        id: 'open-move',
        tone: dOpen > 0 ? 'good' : 'watch',
        title: `Open rate ${dOpen > 0 ? 'rose' : 'fell'} by ${pts(dOpen)}`,
        detail: `${f1(k.openRate.value)} now, against ${f1(k.openRate.previous)} in the period before.${dOpen < 0 ? ' Look at the subject lines and sender name of your latest campaigns.' : ' Note what changed in your latest campaigns and repeat it.'}`,
        href: '/reports',
        hrefLabel: 'Open reports',
      })
    }
    const dClick = k.clickRate.value - k.clickRate.previous
    if (Math.abs(dClick) >= 1) {
      out.push({
        id: 'click-move',
        tone: dClick > 0 ? 'good' : 'watch',
        title: `Click rate ${dClick > 0 ? 'rose' : 'fell'} by ${pts(dClick)}`,
        detail: `${f1(k.clickRate.value)} now, against ${f1(k.clickRate.previous)} before.${dClick < 0 ? ' A single, clear button near the top usually helps.' : ''}`,
        href: '/reports',
        hrefLabel: 'Open reports',
      })
    }
    const dBounce = k.bounceRate.value - k.bounceRate.previous
    if (dBounce >= 1) {
      out.push({
        id: 'bounce-up',
        tone: 'watch',
        title: `Bounce rate rose by ${pts(dBounce)}`,
        detail: `${f1(k.bounceRate.value)} now, against ${f1(k.bounceRate.previous)} before. Check recent lists for old or mistyped addresses before the next send.`,
        href: '/contacts',
        hrefLabel: 'Review contacts',
      })
    }
  }

  // engagement shape
  if (sent >= MIN_SAMPLE && k.openRate.value > 0 && k.clickRate.value === 0) {
    out.push({
      id: 'no-clicks',
      tone: 'watch',
      title: 'People are opening, but nobody is clicking',
      detail: 'Check that each email has a clear link or button, and that the link works. A short, single call to action tends to get more clicks than several.',
      href: '/templates',
      hrefLabel: 'Open templates',
    })
  }
  if (ctx.noTracking.length > 0) {
    out.push({
      id: 'no-tracking',
      tone: 'watch',
      title: `Tracking was off for ${ctx.noTracking.length} campaign${ctx.noTracking.length === 1 ? '' : 's'}`,
      detail: `Opens and clicks cannot be measured for: ${ctx.noTracking.slice(0, 3).join(', ')}${ctx.noTracking.length > 3 ? '…' : ''}. Switch tracking on in the campaign setup if you want these numbers.`,
    })
  }
  if (ctx.noLinks.length > 0) {
    out.push({
      id: 'no-links',
      tone: 'tip',
      title: `${ctx.noLinks.length} campaign${ctx.noLinks.length === 1 ? ' has' : 's have'} no web link to click`,
      detail: `Without a link there can be no clicks: ${ctx.noLinks.slice(0, 3).join(', ')}${ctx.noLinks.length > 3 ? '…' : ''}.`,
    })
  }

  // best and weakest campaign (own history, enough messages)
  const rankd = ctx.campaigns.filter(rankable).sort((a, b) => (b.openRate ?? 0) - (a.openRate ?? 0))
  if (rankd.length >= 2) {
    const best = rankd[0]
    const worst = rankd[rankd.length - 1]
    out.push({
      id: 'best',
      tone: 'good',
      title: `Best open rate: ${best.name}`,
      detail: `${f1(best.openRate)} of ${best.sent} messages, sent ${fmtDayKey(best.sentOn)}. Reuse what worked: its subject line, send day and audience.`,
      href: `/reports/${best.id}`,
      hrefLabel: 'Open this report',
    })
    if ((best.openRate ?? 0) - (worst.openRate ?? 0) >= 5) {
      out.push({
        id: 'worst',
        tone: 'watch',
        title: `Lowest open rate: ${worst.name}`,
        detail: `${f1(worst.openRate)} of ${worst.sent} messages, ${pts((best.openRate ?? 0) - (worst.openRate ?? 0))} below your best. Compare its subject line and audience with the best one.`,
        href: `/reports/${worst.id}`,
        hrefLabel: 'Open this report',
      })
    }
  } else if (ctx.campaigns.length > 0 && rankd.length < 2) {
    out.push({
      id: 'small',
      tone: 'tip',
      title: 'Not enough data to compare campaigns yet',
      detail: `Rankings need at least two campaigns of ${MIN_SAMPLE}+ delivered messages each. Until then, treat the rates as early signs only.`,
    })
  }

  // hard bounces and unsubscribes
  const hard = ctx.campaigns.reduce((a, c) => a + c.hardBounced, 0)
  if (hard > 0) {
    out.push({
      id: 'hard',
      tone: 'watch',
      title: `${hard} hard bounce${hard === 1 ? '' : 's'} in this period`,
      detail: 'A hard bounce means the address does not exist or refuses mail. Remove these addresses from your lists so they do not hurt your sender reputation.',
      href: '/suppression',
      hrefLabel: 'Open suppression list',
    })
  }
  const unsubWorst = [...ctx.campaigns].filter((c) => c.sent >= MIN_SAMPLE && c.unsubscribed >= 2).sort((a, b) => (b.unsubRate ?? 0) - (a.unsubRate ?? 0))[0]
  if (unsubWorst && (unsubWorst.unsubRate ?? 0) >= 1) {
    out.push({
      id: 'unsub',
      tone: 'watch',
      title: `Most unsubscribes: ${unsubWorst.name}`,
      detail: `${unsubWorst.unsubscribed} people unsubscribed (${f1(unsubWorst.unsubRate)}). Check that this email was relevant to the whole audience. Sending to a topic or list that matches the content helps.`,
      href: `/reports/${unsubWorst.id}`,
      hrefLabel: 'Open this report',
    })
  }

  if (ctx.failed > 0) {
    out.push({
      id: 'failed',
      tone: 'watch',
      title: `${ctx.failed} message${ctx.failed === 1 ? '' : 's'} could not be sent`,
      detail: 'These never reached the mail server, so they are not counted in the rates. Check the sender settings and the send log.',
      href: '/logs',
      hrefLabel: 'Open the log',
    })
  }

  // best weekday
  const wd = bestWeekday(ctx)
  if (wd && wd.best.openRate - wd.worst.openRate >= 3) {
    out.push({
      id: 'weekday',
      tone: 'tip',
      title: `${wd.best.day} gets the best opens`,
      detail: `Over the last 180 days, mail sent on ${wd.best.day} was opened ${f1(wd.best.openRate)} of the time (${wd.best.sent} messages), against ${f1(wd.worst.openRate)} on ${wd.worst.day}. This can be chance, so try sending one campaign on ${wd.best.day} and compare.`,
    })
  }

  // audience
  const a = dash.audience
  if (a.newContacts === 0 && dash.totalContacts > 0) {
    out.push({
      id: 'audience-flat',
      tone: 'tip',
      title: 'No new contacts in this period',
      detail: 'A list that stops growing gets stale. Import new contacts from sign-ups, events or enquiries.',
      href: '/contacts?import=1',
      hrefLabel: 'Import contacts',
    })
  } else if (a.newContacts > 0 && a.previous > 0 && a.newContacts >= a.previous * 1.2) {
    out.push({
      id: 'audience-up',
      tone: 'good',
      title: `Audience grew faster: +${a.newContacts} new contacts`,
      detail: `Against +${a.previous} in the period before. Give the new contacts a welcome message or place them in a topic.`,
      href: '/contacts/topics',
      hrefLabel: 'Manage topics',
    })
  }

  const rank = { watch: 0, good: 1, tip: 2 } as const
  return out.sort((x, y) => rank[x.tone] - rank[y.tone]).slice(0, 7)
}

function headline(ctx: Context): string {
  const { dash } = ctx
  const k = dash.kpis
  if (!dash.hasSends) return 'No campaigns have been sent yet.'
  const n = dash.deliverability.sent
  if (n === 0) return 'No messages were sent in this period.'
  const c = ctx.campaigns.length
  return `${n.toLocaleString('en-IN')} message${n === 1 ? '' : 's'} sent across ${c} campaign${c === 1 ? '' : 's'}. Open rate ${f1(k.openRate.value)}, click rate ${f1(k.clickRate.value)}, bounce rate ${f1(k.bounceRate.value)}.`
}

export const SUGGESTED_QUESTIONS = [
  'Give me a summary',
  'Which campaign did best?',
  'How can I improve my open rate?',
  'Why are people not clicking?',
  'Is my bounce rate a problem?',
  'When should I send?',
]

export async function buildInsights(range: DashRange): Promise<InsightsReport> {
  const ctx = await loadContext(range)
  return {
    generatedAt: new Date().toISOString(),
    range,
    basis: { messages: ctx.dash.deliverability.sent, campaigns: ctx.campaigns.length },
    headline: headline(ctx),
    insights: findings(ctx),
    suggestedQuestions: SUGGESTED_QUESTIONS,
  }
}

// --- Questions ---------------------------------------------------------------------------------

const link = (label: string, href: string) => ({ label, href })

export async function answerQuestion(question: string, range: DashRange): Promise<Answer> {
  const ctx = await loadContext(range)
  const q = question.toLowerCase()
  const { dash } = ctx
  const k = dash.kpis
  const sent = dash.deliverability.sent
  const has = (re: RegExp) => re.test(q)
  const none: Answer = {
    text: dash.hasSends ? 'There are no sent messages in the selected date range, so I have no numbers to go on. Try a longer range.' : 'No campaigns have been sent yet, so there is nothing to analyse.',
    bullets: [],
    links: [link('Create a campaign', '/campaigns/new')],
  }

  if (has(/best|top|highest|winner|most successful/) && has(/campaign|email|mail|send|sent|open/)) {
    const rankd = ctx.campaigns.filter(rankable).sort((a, b) => (b.openRate ?? 0) - (a.openRate ?? 0))
    if (rankd.length === 0) return { text: `I need at least one campaign with ${MIN_SAMPLE}+ delivered messages in this range to name a best one.`, bullets: [], links: [link('Open reports', '/reports')] }
    const b = rankd[0]
    return {
      text: `${b.name} had the best open rate: ${f1(b.openRate)} of ${b.sent} messages.`,
      bullets: [`Click rate ${f1(b.clickRate)}, bounce rate ${f1(b.bounceRate)}.`, `Sent ${fmtDayKey(b.sentOn)}.`, ...(rankd.length > 1 ? [`Runner-up: ${rankd[1].name} at ${f1(rankd[1].openRate)}.`] : [])],
      links: [link('Open this report', `/reports/${b.id}`)],
    }
  }
  if (has(/worst|lowest|weak|poor|underperform/)) {
    const rankd = ctx.campaigns.filter(rankable).sort((a, b) => (a.openRate ?? 0) - (b.openRate ?? 0))
    if (rankd.length === 0) return { text: `I need at least one campaign with ${MIN_SAMPLE}+ delivered messages in this range to compare.`, bullets: [], links: [link('Open reports', '/reports')] }
    const w = rankd[0]
    return {
      text: `${w.name} had the lowest open rate: ${f1(w.openRate)} of ${w.sent} messages.`,
      bullets: ['Compare its subject line, send day and audience with your best campaign.', 'A subject line that says what is inside, in under about eight words, is a good thing to test.'],
      links: [link('Open this report', `/reports/${w.id}`)],
    }
  }
  if (has(/click/)) {
    if (sent === 0) return none
    const bullets = [`Click rate is ${f1(k.clickRate.value)}${dash.previousSent > 0 ? ` (${f1(k.clickRate.previous)} in the period before)` : ''}.`]
    if (k.openRate.value > 0) bullets.push(`Of the people who opened, about ${((k.clickRate.value / k.openRate.value) * 100).toFixed(0)}% clicked.`)
    if (ctx.noLinks.length) bullets.push(`These campaigns have no link at all: ${ctx.noLinks.slice(0, 3).join(', ')}.`)
    bullets.push('Try one clear button near the top, and use words that say what happens next, such as "Download the report".')
    return { text: k.clickRate.value === 0 ? 'No clicks were recorded in this period.' : 'Here is how clicks are going.', bullets, links: [link('Open templates', '/templates'), link('Open reports', '/reports')] }
  }
  if (has(/bounce|deliver|undeliver|bad address|invalid/)) {
    if (sent === 0) return none
    const d = dash.deliverability
    const hard = ctx.campaigns.reduce((a, c) => a + c.hardBounced, 0)
    return {
      text: `Bounce rate is ${f1(k.bounceRate.value)}: ${d.bounced} of ${d.sent} accepted messages bounced. Delivery rate is ${f1(d.rate)}.`,
      bullets: [
        ...(dash.previousSent > 0 ? [`It was ${f1(k.bounceRate.previous)} in the period before.`] : []),
        ...(hard > 0 ? [`${hard} were hard bounces (address does not exist). Remove them from your lists.`] : []),
        'I do not have a target figure for you, so I compare with your own history. If it keeps rising, clean the list or check how the addresses were collected.',
      ],
      links: [link('Suppression list', '/suppression'), link('Contacts', '/contacts')],
    }
  }
  if (has(/unsub|opt.?out|remove me/)) {
    if (sent === 0) return none
    const total = ctx.campaigns.reduce((a, c) => a + c.unsubscribed, 0)
    const w = [...ctx.campaigns].filter((c) => c.unsubscribed > 0).sort((a, b) => (b.unsubRate ?? 0) - (a.unsubRate ?? 0))[0]
    return {
      text: total === 0 ? 'Nobody unsubscribed from the campaigns in this range.' : `${total} people unsubscribed from campaigns in this range.`,
      bullets: w ? [`Most: ${w.name}, ${w.unsubscribed} (${f1(w.unsubRate)}).`, 'Send each email to the topic or list it is relevant to.'] : [],
      links: [link('Suppression list', '/suppression')],
    }
  }
  if (has(/when|day|time|best.*send|send.*best|schedule/)) {
    const wd = bestWeekday(ctx)
    if (!wd) return { text: `I do not have enough data yet. I need ${MIN_SAMPLE}+ delivered messages on at least two different weekdays.`, bullets: ['Keep sending, and ask again later.'], links: [] }
    const ranked = ctx.weekdays.filter((w) => w.sent >= MIN_SAMPLE).sort((a, b) => b.openRate - a.openRate)
    return {
      text: `${wd.best.day} has the best open rate in your history: ${f1(wd.best.openRate)} (${wd.best.sent} messages).`,
      bullets: [...ranked.slice(0, 4).map((w) => `${w.day}: ${f1(w.openRate)} of ${w.sent} messages`), 'Based on the last 180 days. The gap can be chance, so test it on one campaign.'],
      links: [],
    }
  }
  if (has(/audience|contact|grow|list|subscriber/)) {
    const a = dash.audience
    return {
      text: `You have ${dash.totalContacts.toLocaleString('en-IN')} contacts. ${a.newContacts} were added in this period, against ${a.previous} in the period before.`,
      bullets: dash.topTopics.length ? [`Largest topic: ${dash.topTopics[0].name} (${dash.topTopics[0].contacts} contacts).`] : ['No contacts have a topic yet. Topics let you send each email only to people it suits.'],
      links: [link('Manage topics', '/contacts/topics'), link('Import contacts', '/contacts?import=1')],
    }
  }
  if (has(/improve|suggest|tip|recommend|better|increase|boost|raise|what should|advice|how can|how do/) || has(/open/)) {
    if (sent === 0) return none
    const f = findings(ctx).filter((i) => i.tone !== 'good').slice(0, 3)
    const bullets = f.map((i) => `${i.title}. ${i.detail}`)
    if (has(/open/)) bullets.push('Opens are mostly decided by the sender name and the subject line. Test two subject lines on a small part of the list first.')
    if (bullets.length === 0) bullets.push('Nothing in your numbers needs fixing right now. Keep testing one thing at a time, such as the subject line.')
    return { text: `Open rate is ${f1(k.openRate.value)}${dash.previousSent > 0 ? ` (${f1(k.openRate.previous)} before)` : ''}. Here is what I would look at, based on your data.`, bullets, links: [link('Open reports', '/reports')] }
  }
  if (has(/summary|overview|how.*(doing|going|perform)|status|report/) || q.trim().length < 3) {
    if (sent === 0) return none
    return { text: headline(ctx), bullets: findings(ctx).slice(0, 4).map((i) => `${i.title}.`), links: [link('Open reports', '/reports')] }
  }
  return {
    text: 'I can answer questions about your campaign numbers: open, click and bounce rates, your best or weakest campaign, unsubscribes, the best day to send, and audience growth. Try one of the suggestions.',
    bullets: [],
    links: [],
  }
}
