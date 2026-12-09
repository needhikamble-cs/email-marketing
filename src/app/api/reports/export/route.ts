import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { getCampaign } from '@/lib/campaigns'
import { sanitiseFilename } from '@/lib/paths'
import { parseFilter, recipientsCsv } from '@/lib/reports'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams
    const campaignId = p.get('campaignId')
    if (!campaignId) return NextResponse.json({ error: 'Missing campaign id.' }, { status: 400 })
    const filter = parseFilter(p.get('status'))
    const { campaign } = await getCampaign(campaignId)
    const csv = await recipientsCsv(campaignId, filter, p.get('q') ?? '')
    const name = `${sanitiseFilename(campaign.name, 'campaign')}-${filter}.csv`
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${name}"`,
      },
    })
  } catch (err) {
    return errorResponse(err)
  }
}
