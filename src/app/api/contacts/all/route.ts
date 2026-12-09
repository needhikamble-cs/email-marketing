import { NextResponse } from 'next/server'
import { z } from 'zod'

import { allContactsQueryFromParams, queryAllContacts } from '@/lib/allContacts'
import { actorOr401, listFail } from '@/lib/listApi'
import { deleteDetachedContacts } from '@/lib/lists'

export const runtime = 'nodejs'

/** Every contact across all lists, plus contacts whose list was deleted ("not in any list"). */
export async function GET(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const p = new URL(request.url).searchParams
    return NextResponse.json(await queryAllContacts(allContactsQueryFromParams(p), actor))
  } catch (err) {
    return listFail(err)
  }
}

/** Permanently deletes contacts that are not in any list. This is the only way a contact is deleted outright. */
export async function DELETE(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { ids } = z.object({ ids: z.array(z.string()).min(1, 'Select at least one contact.') }).parse(await request.json())
    return NextResponse.json({ deleted: await deleteDetachedContacts(ids) })
  } catch (err) {
    return listFail(err)
  }
}
