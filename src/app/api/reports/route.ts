import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { getBounceStatus, isBounceConfigured } from '@/lib/bounces'
import { getCampaign, listCampaigns, trackingInfo } from '@/lib/campaigns'
import { clickableLinkCount } from '@/lib/preflight'
import { NO_AUDIENCE, audiencesFor } from '@/lib/reportAudience'
import { rates } from '@/lib/reportRates'
import { EMPTY_STATS, ignoredHits, statsFor, timeline, topLinks } from '@/lib/reports'
import { baseUrlProblem } from '@/lib/trackingSign'

export const runtime = 'nodejs'

/** No id: every campaign that has been sent, with its numbers. With ?id=: the full report. */
export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')

    if (!id) {
      const sent = (await listCampaigns()).filter((c) => c.status !== 'draft')
      const stats = await statsFor(sent.map((c) => c.id))
      const info = await trackingInfo(sent.map((c) => c.id))
      const audiences = await audiencesFor(sent.map((c) => c.id))
      return NextResponse.json({
        // Without a bounce reader, "Delivered" and "Bounced" cannot be confirmed. The page says so.
        bounceConfigured: isBounceConfigured(),
        campaigns: sent.map((c) => {
          const s = stats.get(c.id) ?? EMPTY_STATS
          const t = info.get(c.id) ?? { trackingOn: true, clickableLinks: 1 }
          return { ...c, stats: s, rates: rates(s), trackingOn: t.trackingOn, clickableLinks: t.clickableLinks, audience: audiences.get(c.id) ?? NO_AUDIENCE }
        }),
      })
    }

    const { campaign } = await getCampaign(id)
    const stats = (await statsFor([id])).get(id) ?? EMPTY_STATS
    const [tl, links, bounce, ignored] = await Promise.all([
      timeline(id),
      topLinks(id),
      getBounceStatus(),
      ignoredHits(id),
    ])
    const { state: _state, ...summary } = campaign
    return NextResponse.json({
      campaign: summary,
      trackingOn: (campaign.state as { trackEngagement?: boolean }).trackEngagement !== false,
      clickableLinks: clickableLinkCount(String((campaign.state as { html?: string }).html ?? '')),
      stats,
      rates: rates(stats),
      timeline: tl,
      topLinks: links,
      bounce,
      ignored,
      baseUrlProblem: baseUrlProblem(),
    })
  } catch (err) {
    return errorResponse(err)
  }
}
