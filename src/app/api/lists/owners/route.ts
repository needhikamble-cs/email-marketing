import { NextResponse } from 'next/server'

import { actorOr401, listFail } from '@/lib/listApi'
import { listOwners } from '@/lib/listsManage'

export const runtime = 'nodejs'

/** Active staff users who can own a list (id and name only). Plus who is asking, so the form can default to them. */
export async function GET() {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    return NextResponse.json({ owners: await listOwners(), me: actor })
  } catch (err) {
    return listFail(err)
  }
}
