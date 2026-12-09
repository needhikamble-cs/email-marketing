import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { parseFilter, queryRecipients } from '@/lib/reports'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams
    const campaignId = p.get('campaignId')
    if (!campaignId) return NextResponse.json({ error: 'Missing campaign id.' }, { status: 400 })
    return NextResponse.json(
      await queryRecipients({
        campaignId,
        filter: parseFilter(p.get('status')),
        q: p.get('q') ?? '',
        page: Number(p.get('page') ?? 1),
        pageSize: Number(p.get('pageSize') ?? 50),
      }),
    )
  } catch (err) {
    return errorResponse(err)
  }
}
