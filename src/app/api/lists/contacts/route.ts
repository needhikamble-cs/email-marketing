import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { actorOr401, assertCanEdit, listFail } from '@/lib/listApi'
import { getListRow } from '@/lib/listsManage'
import { addContact, deleteContact, getList, queryContacts, updateContact } from '@/lib/lists'

export const runtime = 'nodejs'

const valuesSchema = z.record(z.string(), z.unknown())

const fail = listFail

/** Paged, searchable contacts of one list. */
export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams
    const listId = p.get('listId')
    if (!listId) return NextResponse.json({ error: 'Missing list id.' }, { status: 400 })
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const list = await getList(listId)
    if (!list) return NextResponse.json({ error: 'List not found.' }, { status: 404 })
    const result = await queryContacts({
      listId,
      q: p.get('q') ?? '',
      filter: p.get('filter') === 'invalid' ? 'invalid' : 'all',
      categoryIds: (p.get('categories') ?? '').split(',').filter(Boolean),
      page: Number(p.get('page') ?? 1),
      pageSize: Number(p.get('pageSize') ?? 50),
    })
    return NextResponse.json({ list, info: await getListRow(listId, actor), ...result })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { listId, values, categoryIds } = z
      .object({ listId: z.string().min(1), values: valuesSchema, categoryIds: z.array(z.string()).optional() })
      .parse(await request.json())
    await assertCanEdit(listId, actor)
    return NextResponse.json({ contact: await addContact(listId, values, categoryIds) })
  } catch (err) {
    return fail(err)
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const { listId, id, values, categoryIds } = z
      .object({
        listId: z.string().min(1),
        id: z.string().min(1),
        values: valuesSchema,
        categoryIds: z.array(z.string()).optional(),
      })
      .parse(await request.json())
    await assertCanEdit(listId, actor)
    return NextResponse.json({ contact: await updateContact(listId, id, values, categoryIds) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const p = new URL(request.url).searchParams
    const listId = p.get('listId')
    const id = p.get('id')
    if (!listId || !id) return NextResponse.json({ error: 'Missing list or contact id.' }, { status: 400 })
    await assertCanEdit(listId, actor)
    if (!(await deleteContact(listId, id))) {
      return NextResponse.json({ error: 'Contact not found.' }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
