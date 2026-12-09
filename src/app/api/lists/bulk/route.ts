import { NextResponse } from 'next/server'
import { z } from 'zod'

import { actorOr401, filterSchema, listFail } from '@/lib/listApi'
import {
  bulkChangeOwner,
  bulkDelete,
  bulkFavorite,
  bulkUpdate,
  resolveSelection,
} from '@/lib/listsManage'

export const runtime = 'nodejs'

const selection = {
  /** The lists ticked on screen. */
  ids: z.array(z.string()).optional(),
  /** Or "every list matching these filters" (select all across pages). */
  filter: filterSchema.optional(),
}

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('delete'), deleteContacts: z.boolean().default(false), ...selection }),
  z.object({
    action: z.literal('update'),
    description: z.string().max(500, 'The description can be up to 500 characters.').optional(),
    addTags: z.array(z.string()).optional(),
    removeTags: z.array(z.string()).optional(),
    ...selection,
  }),
  z.object({ action: z.literal('owner'), ownerId: z.string().min(1, 'Choose the new owner.'), ...selection }),
  z.object({ action: z.literal('favorite'), favorite: z.boolean(), ...selection }),
])

/**
 * Bulk actions on lists. Lists the caller may not change are skipped and counted, not failed.
 * Deleting a list keeps its contacts unless deleteContacts is true.
 */
export async function POST(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const body = schema.parse(await request.json())
    const ids = await resolveSelection({ ids: body.ids, filter: body.filter }, actor)
    if (ids.length === 0) return NextResponse.json({ error: 'No lists matched.' }, { status: 400 })

    switch (body.action) {
      case 'delete':
        return NextResponse.json(await bulkDelete(ids, { deleteContacts: body.deleteContacts }, actor))
      case 'update': {
        const hasChange = body.description !== undefined || (body.addTags?.length ?? 0) > 0 || (body.removeTags?.length ?? 0) > 0
        if (!hasChange) return NextResponse.json({ error: 'Choose something to change.' }, { status: 400 })
        return NextResponse.json(await bulkUpdate(ids, body, actor))
      }
      case 'owner':
        return NextResponse.json(await bulkChangeOwner(ids, body.ownerId, actor))
      case 'favorite':
        return NextResponse.json(await bulkFavorite(ids, body.favorite, actor))
    }
  } catch (err) {
    return listFail(err)
  }
}
