import { isBounceConfigured } from './bounces'
import { listCampaigns } from './campaigns'
import { col } from './db'
import type { MessageDoc } from './messages'
import { baseUrlProblem } from './trackingSign'

export interface AppNotification {
  id: string
  tone: 'error' | 'warn' | 'info'
  title: string
  detail: string
  href: string
}

const DAY = 86_400_000

/** Things worth a look, worked out from the live data. Nothing is stored. */
export async function buildNotifications(): Promise<AppNotification[]> {
  const out: AppNotification[] = []
  const now = Date.now()
  const since7 = new Date(now - 7 * DAY)

  const campaigns = await listCampaigns()
  for (const c of campaigns) {
    const age = now - new Date(c.updatedAt).getTime()
    const name = c.name || 'Untitled campaign'
    if (c.status === 'sending') {
      out.push({ id: `send-${c.id}`, tone: 'info', title: 'Sending now', detail: name, href: `/campaigns/${c.id}` })
    } else if ((c.status === 'interrupted' || c.status === 'failed') && age < 14 * DAY) {
      out.push({
        id: `bad-${c.id}`,
        tone: 'error',
        title: c.status === 'interrupted' ? 'A send was interrupted' : 'A campaign failed',
        detail: `${name}. Check who received it.`,
        href: `/reports/${c.id}`,
      })
    } else if (c.status === 'stopped' && age < 14 * DAY) {
      out.push({ id: `stop-${c.id}`, tone: 'warn', title: 'A campaign was stopped', detail: name, href: `/reports/${c.id}` })
    }
  }

  const messages = await col<MessageDoc>('messages')
  const [bounces, unsubs] = await Promise.all([
    messages.countDocuments({ 'bounce.at': { $gte: since7 } }),
    messages.countDocuments({ unsubscribedAt: { $gte: since7 } }),
  ])
  if (bounces > 0) {
    out.push({ id: 'bounces7', tone: 'warn', title: `${bounces.toLocaleString('en-IN')} bounce${bounces === 1 ? '' : 's'} in the last 7 days`, detail: 'See which addresses failed.', href: '/reports' })
  }
  if (unsubs > 0) {
    out.push({ id: 'unsubs7', tone: 'info', title: `${unsubs.toLocaleString('en-IN')} unsubscribe${unsubs === 1 ? '' : 's'} in the last 7 days`, detail: 'They are on the do-not-send list.', href: '/suppression' })
  }

  const problem = baseUrlProblem()
  if (problem) {
    out.push({ id: 'baseurl', tone: 'warn', title: 'Tracking links will not work yet', detail: 'The public address is missing or not https. Ask IT.', href: '/settings' })
  }
  if (!isBounceConfigured()) {
    out.push({ id: 'bounce-off', tone: 'info', title: 'Bounce checking is off', detail: 'Delivered reads high until IT sets up the bounce reader.', href: '/reports' })
  }

  const rank = { error: 0, warn: 1, info: 2 } as const
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]).slice(0, 10)
}
