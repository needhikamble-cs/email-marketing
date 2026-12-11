import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { isBounceConfigured } from '@/lib/bounces'
import { listCampaigns, trackingInfo, type CampaignSummary } from '@/lib/campaigns'
import { listLists } from '@/lib/lists'
import { audiencesFor } from '@/lib/reportAudience'
import { rates } from '@/lib/reportRates'
import { EMPTY_STATS, statsFor } from '@/lib/reports'

export const runtime = 'nodejs'

/**
 * List-based reports: every saved contact list with the campaigns that were sent to it.
 * Each campaign carries its own numbers (computed live from `messages`, the same rules as every other
 * report), so the page can add them up for any date range. Campaigns sent to topics or to an uploaded
 * sheet belong to no saved list; they come back under `other` so nothing is hidden or double counted.
 */
export async function GET() {
  try {
    const sent = (await listCampaigns()).filter((c) => c.status !== 'draft')
    const ids = sent.map((c) => c.id)
    const [stats, audiences, lists, info] = await Promise.all([statsFor(ids), audiencesFor(ids), listLists(), trackingInfo(ids)])

    const row = (c: CampaignSummary) => {
      const s = stats.get(c.id) ?? EMPTY_STATS
      return { id: c.id, name: c.name, subject: c.subject, status: c.status, sentAt: c.startedAt ?? c.updatedAt, stats: s, rates: rates(s), trackingOn: info.get(c.id)?.trackingOn ?? true }
    }

    const byList = new Map<string, ReturnType<typeof row>[]>()
    const other = { topics: [] as ReturnType<typeof row>[], uploads: [] as ReturnType<typeof row>[], removedLists: [] as ReturnType<typeof row>[] }
    for (const c of sent) {
      const a = audiences.get(c.id)
      if (a?.kind === 'list' && a.listId) byList.set(a.listId, [...(byList.get(a.listId) ?? []), row(c)])
      else if (a?.kind === 'topics') other.topics.push(row(c))
      else if (a?.kind === 'removed-list') other.removedLists.push(row(c))
      else other.uploads.push(row(c))
    }

    return NextResponse.json({
      bounceConfigured: isBounceConfigured(),
      lists: lists.map((l) => ({
        id: l.id,
        name: l.name,
        description: l.description ?? '',
        contactCount: l.contactCount,
        invalidCount: l.invalidCount,
        createdAt: l.createdAt,
        campaigns: byList.get(l.id) ?? [],
      })),
      other,
    })
  } catch (err) {
    return errorResponse(err)
  }
}
