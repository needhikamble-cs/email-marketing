import { NextResponse } from 'next/server'
import { z } from 'zod'

import { actorOr401, assertCanEdit, listFail } from '@/lib/listApi'
import { addExistingContacts, removeContacts } from '@/lib/lists'

export const runtime = 'nodejs'

const schema = z.discriminatedUnion('action', [
  /** Take contacts out of this list only. ids omitted = every contact in the list. */
  z.object({ action: z.literal('remove'), listId: z.string().min(1), ids: z.array(z.string()).optional() }),
  /** Add copies of contacts to this list: chosen contacts (any list), or every contact of another list. */
  z.object({
    action: z.literal('add'),
    listId: z.string().min(1),
    contactIds: z.array(z.string()).optional(),
    fromListId: z.string().optional(),
  }),
  /** Copy contacts of listId into another list. */
  z.object({
    action: z.literal('copy'),
    listId: z.string().min(1),
    targetListId: z.string().min(1, 'Choose the list to copy to.'),
    ids: z.array(z.string()).min(1, 'Select at least one contact.'),
  }),
])

export async function POST(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const body = schema.parse(await request.json())
    switch (body.action) {
      case 'remove': {
        await assertCanEdit(body.listId, actor)
        return NextResponse.json({ removed: await removeContacts(body.listId, body.ids) })
      }
      case 'add': {
        await assertCanEdit(body.listId, actor)
        return NextResponse.json({
          report: await addExistingContacts(body.listId, { contactIds: body.contactIds, fromListId: body.fromListId }),
        })
      }
      case 'copy': {
        await assertCanEdit(body.targetListId, actor)
        return NextResponse.json({ report: await addExistingContacts(body.targetListId, { contactIds: body.ids }) })
      }
    }
  } catch (err) {
    return listFail(err)
  }
}
