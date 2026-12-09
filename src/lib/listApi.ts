import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from './apiError'
import { canEditList } from './listFilters'
import { ListError, type Actor, type ListQueryInput, type OptInFilter } from './listsManage'
import { getList } from './lists'
import { requireUser } from './session'

/** Shared plumbing for the lists routes: who is calling, what they may do, and error responses. */

export async function actorOr401(): Promise<Actor | NextResponse> {
  const a = await requireUser()
  return a instanceof NextResponse ? a : { id: a.id, role: a.role }
}

export function listFail(err: unknown): NextResponse {
  if (err instanceof ListError) return NextResponse.json({ error: err.message }, { status: err.status })
  if (err instanceof z.ZodError) {
    return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
  }
  return errorResponse(err)
}

/** Throws a 404 / 403 ListError unless the caller may change this list's contacts. */
export async function assertCanEdit(listId: string, actor: Actor): Promise<void> {
  const list = await getList(listId)
  if (!list) throw new ListError('List not found. It may have been deleted.', 404)
  if (!canEditList(list, actor)) {
    throw new ListError('Only the list owner or an administrator can change this list.', 403)
  }
}

const csv = (v: string | null) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean)

export function queryFromParams(p: URLSearchParams): ListQueryInput {
  const optIn = p.get('optIn')
  const view = p.get('view')
  return {
    q: p.get('q') ?? '',
    owners: csv(p.get('owners')),
    optIn: (optIn === 'subscribed' || optIn === 'has-unsubscribed' ? optIn : '') as OptInFilter,
    created: p.get('created') ?? '',
    from: p.get('from') ?? undefined,
    to: p.get('to') ?? undefined,
    tag: p.get('tag') ?? undefined,
    view: view === 'mine' || view === 'favorites' ? view : 'all',
    sort: p.get('sort') ?? undefined,
    page: Number(p.get('page') ?? 1),
    pageSize: Number(p.get('pageSize') ?? 20),
  }
}

/** The same filter, as the JSON body of a bulk request ("every list matching these filters"). */
export const filterSchema = z.object({
  q: z.string().optional(),
  owners: z.array(z.string()).optional(),
  optIn: z.enum(['', 'subscribed', 'has-unsubscribed']).optional(),
  created: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  tag: z.string().optional(),
  view: z.enum(['all', 'mine', 'favorites']).optional(),
})
