import { NextResponse } from 'next/server'

import { actorOr401, listFail, queryFromParams } from '@/lib/listApi'
import { listsToCsv, queryLists } from '@/lib/listsManage'

export const runtime = 'nodejs'

/**
 * A CSV with one row per list (name, description, owner, tags, contact counts, dates).
 * ?ids=a,b exports those lists; otherwise every list matching the current filters.
 * (The contacts of one list are exported by /api/lists/export?id=.)
 */
export async function GET(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const p = new URL(request.url).searchParams
    const picked = (p.get('ids') ?? '').split(',').filter(Boolean)
    const ids = picked.length > 0 ? picked : (await queryLists({ ...queryFromParams(p), page: 1, pageSize: 200 }, actor)).ids
    const csv = await listsToCsv(ids, actor)
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="lists.csv"',
      },
    })
  } catch (err) {
    return listFail(err)
  }
}
