import { NextResponse } from 'next/server'

import { allContactsQueryFromParams, allContactsToCsv } from '@/lib/allContacts'
import { errorResponse } from '@/lib/apiError'
import { actorOr401 } from '@/lib/listApi'
import { formatCreated } from '@/lib/listFilters'

export const runtime = 'nodejs'

/** Downloads the contacts matching the current All contacts filters as a CSV. */
export async function GET(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { csv } = await allContactsToCsv(allContactsQueryFromParams(new URL(request.url).searchParams))
    const stamp = formatCreated(new Date().toISOString()).date
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="contacts-${stamp}.csv"`,
      },
    })
  } catch (err) {
    return errorResponse(err)
  }
}
