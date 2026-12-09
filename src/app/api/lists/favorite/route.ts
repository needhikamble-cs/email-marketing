import { NextResponse } from 'next/server'
import { z } from 'zod'

import { actorOr401, listFail } from '@/lib/listApi'
import { setFavorite } from '@/lib/listsManage'

export const runtime = 'nodejs'

/** Marks or unmarks a list as a favourite for the signed-in user only. */
export async function POST(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { listId, favorite } = z.object({ listId: z.string().min(1), favorite: z.boolean() }).parse(await request.json())
    await setFavorite(listId, favorite, actor)
    return NextResponse.json({ ok: true, favorite })
  } catch (err) {
    return listFail(err)
  }
}
