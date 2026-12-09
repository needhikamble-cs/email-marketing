import { NextResponse } from 'next/server'
import { z } from 'zod'

import { actorOr401, assertCanEdit, listFail } from '@/lib/listApi'
import { ListError, listOwners, updateListDetails } from '@/lib/listsManage'
import { createList, deleteList, listLists } from '@/lib/lists'

export const runtime = 'nodejs'

const createSchema = z.object({
  name: z.string().trim().min(1, 'Give the list a name.'),
  /** Empty only for a list that starts with no contacts. */
  headers: z.array(z.string()).default([]),
  emailColumn: z.string().default(''),
  sheetFilename: z.string().optional(),
  rows: z.array(z.record(z.string(), z.unknown())).default([]),
  categoryIds: z.array(z.string()).default([]),
  description: z.string().max(500, 'The description can be up to 500 characters.').optional(),
  ownerId: z.string().optional(),
  tags: z.array(z.string()).optional(),
  /** Start the list empty instead of from a sheet. */
  allowEmpty: z.boolean().optional(),
})

export async function GET() {
  try {
    return NextResponse.json({ lists: await listLists() })
  } catch (err) {
    return listFail(err)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const input = createSchema.parse(await request.json())

    // The owner is the person creating the list, unless an administrator picks someone else.
    let ownerId = actor.id
    if (input.ownerId && input.ownerId !== actor.id) {
      if (actor.role !== 'admin') throw new ListError('Only an administrator can create a list for someone else.', 403)
      if (!(await listOwners()).some((o) => o.id === input.ownerId)) throw new ListError('The chosen owner is not an active user.')
      ownerId = input.ownerId
    }
    return NextResponse.json(await createList({ ...input, ownerId }))
  } catch (err) {
    return listFail(err)
  }
}

/** Edit a list's name, description, owner or tags. */
export async function PATCH(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { id, ...patch } = z
      .object({
        id: z.string().min(1),
        name: z.string().optional(),
        description: z.string().max(500, 'The description can be up to 500 characters.').optional(),
        ownerId: z.string().optional(),
        tags: z.array(z.string()).optional(),
      })
      .parse(await request.json())
    await updateListDetails(id, patch, actor)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return listFail(err)
  }
}

/** Deletes the list. Its contacts are kept unless deleteContacts=1 is sent. */
export async function DELETE(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const p = new URL(request.url).searchParams
    const id = p.get('id')
    if (!id) return NextResponse.json({ error: 'Missing list id.' }, { status: 400 })
    await assertCanEdit(id, actor)
    if (!(await deleteList(id, { deleteContacts: p.get('deleteContacts') === '1' }))) {
      return NextResponse.json({ error: 'List not found.' }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return listFail(err)
  }
}
