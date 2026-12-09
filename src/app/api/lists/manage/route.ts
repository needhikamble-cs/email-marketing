import { NextResponse } from 'next/server'

import { actorOr401, listFail, queryFromParams } from '@/lib/listApi'
import { queryLists } from '@/lib/listsManage'

export const runtime = 'nodejs'

/** The Manage Lists page: filtered, searched, sorted and paged on the server. */
export async function GET(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { ids: _ids, ...result } = await queryLists(queryFromParams(new URL(request.url).searchParams), actor)
    return NextResponse.json(result)
  } catch (err) {
    return listFail(err)
  }
}
