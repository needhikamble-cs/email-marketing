import { csvRow } from './csvLog'
import { col } from './db'
import {
  canEditList,
  createdRange,
  formatCreated,
  inRange,
  matchesSearch,
  normaliseTags,
  parsePreset,
  parseSort,
  sortRows,
  type SortKey,
} from './listFilters'
import { accountFilter, assertNameFree, deleteList, type ContactList } from './lists'
import type { UserDoc } from './users'

/**
 * Everything the Manage Lists page needs, filtered, sorted and counted on the server from the
 * database. Counts come from the contacts collection, never from a stored number.
 */

export interface Actor {
  id: string
  role: 'admin' | 'user'
}

/** Thrown for a rule the person broke or may not do. The route turns it into a 400 / 403. */
export class ListError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 = 400,
  ) {
    super(message)
  }
}

const lists = () => col<ContactList>('lists')
const contacts = () => col<{ id: string; listId: string; valid: boolean; subscriptionStatus?: string }>('contacts')
const users = () => col<UserDoc>('users')
const favorites = () => col<{ userId: string; listId: string; createdAt: string }>('list_favorites')

export type OptInFilter = '' | 'subscribed' | 'has-unsubscribed'

export interface ListQueryInput {
  q?: string
  /** User ids, or "none" for lists with no owner. Several allowed. */
  owners?: string[]
  optIn?: OptInFilter
  created?: string
  from?: string
  to?: string
  tag?: string
  view?: 'all' | 'mine' | 'favorites'
  sort?: string
  page?: number
  pageSize?: number
}

export interface ListRow {
  id: string
  name: string
  description: string
  tags: string[]
  ownerId: string | null
  ownerName: string
  contactCount: number
  invalidCount: number
  unsubscribedCount: number
  createdAt: string
  updatedAt: string
  favorite: boolean
  /** Whether the signed-in user may edit, delete or reassign this list. */
  canEdit: boolean
}

export interface OwnerOption {
  id: string
  name: string
}

export const ownerName = (id: string | undefined, byId: Map<string, string>) =>
  !id ? 'Unassigned' : id === 'dev-bypass' ? 'Administrator' : (byId.get(id) ?? 'Former user')

export async function userNames(): Promise<{ names: Map<string, string>; active: OwnerOption[] }> {
  const docs = await (await users()).find({}, { projection: { _id: 0, id: 1, name: 1, email: 1, active: 1 } }).toArray()
  return {
    names: new Map(docs.map((u) => [u.id, u.name || u.email])),
    active: docs
      .filter((u) => u.active)
      .map((u) => ({ id: u.id, name: u.name || u.email }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}

export async function listOwners(): Promise<OwnerOption[]> {
  return (await userNames()).active
}

async function counts() {
  const rows = await (await contacts())
    .aggregate<{ _id: string; total: number; invalid: number; unsub: number }>([
      {
        $group: {
          _id: '$listId',
          total: { $sum: 1 },
          invalid: { $sum: { $cond: ['$valid', 0, 1] } },
          unsub: { $sum: { $cond: [{ $eq: ['$subscriptionStatus', 'unsubscribed'] }, 1, 0] } },
        },
      },
    ])
    .toArray()
  return new Map(rows.map((r) => [r._id, r]))
}

async function allRows(actor: Actor): Promise<{ rows: ListRow[]; owners: OwnerOption[] }> {
  const [docs, c, u, favs] = await Promise.all([
    (await lists()).find(accountFilter(), { projection: { _id: 0 } }).toArray(),
    counts(),
    userNames(),
    (await favorites()).find({ userId: actor.id }).toArray(),
  ])
  const favSet = new Set(favs.map((f) => f.listId))
  const rows: ListRow[] = docs.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description ?? '',
    tags: l.tags ?? [],
    ownerId: l.ownerId ?? null,
    ownerName: ownerName(l.ownerId, u.names),
    contactCount: c.get(l.id)?.total ?? 0,
    invalidCount: c.get(l.id)?.invalid ?? 0,
    unsubscribedCount: c.get(l.id)?.unsub ?? 0,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    favorite: favSet.has(l.id),
    canEdit: canEditList(l, actor),
  }))
  return { rows, owners: u.active }
}

export async function queryLists(input: ListQueryInput, actor: Actor) {
  const { rows, owners } = await allRows(actor)

  const range = createdRange(parsePreset(input.created), input.from, input.to)
  if ('error' in range) throw new ListError(range.error)

  const owned = new Set(input.owners ?? [])
  let out = rows.filter((r) => {
    if (input.view === 'mine' && r.ownerId !== actor.id) return false
    if (input.view === 'favorites' && !r.favorite) return false
    if (owned.size > 0 && !owned.has(r.ownerId ?? 'none')) return false
    if (input.optIn === 'subscribed' && r.unsubscribedCount > 0) return false
    if (input.optIn === 'has-unsubscribed' && r.unsubscribedCount === 0) return false
    if (input.tag && !r.tags.some((t) => t.toLowerCase() === input.tag!.toLowerCase())) return false
    if (!inRange(r.createdAt, range)) return false
    return matchesSearch(r, input.q ?? '')
  })
  out = sortRows(out, parseSort(input.sort) as SortKey)

  const pageSize = Math.min(200, Math.max(1, input.pageSize ?? 20))
  const total = out.length
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(pages, Math.max(1, input.page ?? 1))

  // Facets are counted over every list, so choosing one owner does not hide the others.
  const ownerCount = new Map<string, number>()
  const tagCount = new Map<string, { tag: string; n: number }>()
  for (const r of rows) {
    ownerCount.set(r.ownerId ?? 'none', (ownerCount.get(r.ownerId ?? 'none') ?? 0) + 1)
    for (const t of r.tags) {
      const k = t.toLowerCase()
      tagCount.set(k, { tag: tagCount.get(k)?.tag ?? t, n: (tagCount.get(k)?.n ?? 0) + 1 })
    }
  }
  const ownerFacets = [
    ...[...ownerCount.entries()]
      .filter(([id]) => id !== 'none')
      .map(([id, n]) => ({ id, name: rows.find((r) => r.ownerId === id)?.ownerName ?? 'Former user', count: n })),
    ...(ownerCount.has('none') ? [{ id: 'none', name: 'Unassigned', count: ownerCount.get('none')! }] : []),
  ].sort((a, b) => a.name.localeCompare(b.name))

  return {
    lists: out.slice((page - 1) * pageSize, page * pageSize),
    ids: out.map((r) => r.id),
    total,
    page,
    pages,
    pageSize,
    facets: {
      owners: ownerFacets,
      tags: [...tagCount.values()].sort((a, b) => a.tag.localeCompare(b.tag)),
      all: rows.length,
      mine: rows.filter((r) => r.ownerId === actor.id).length,
      favorites: rows.filter((r) => r.favorite).length,
      unsubscribed: rows.filter((r) => r.unsubscribedCount > 0).length,
    },
    owners,
    me: { id: actor.id, role: actor.role },
  }
}

// --- Single list ----------------------------------------------------------------------------

export async function getListRow(id: string, actor: Actor): Promise<ListRow | null> {
  const { rows } = await allRows(actor)
  return rows.find((r) => r.id === id) ?? null
}

async function requireOwnerExists(ownerId: string) {
  if (ownerId === 'dev-bypass') return
  const u = await (await users()).findOne({ id: ownerId })
  if (!u || !u.active) throw new ListError('The chosen owner is not an active user.')
}

export interface ListPatch {
  name?: string
  description?: string
  ownerId?: string
  tags?: string[]
}

export async function updateListDetails(id: string, patch: ListPatch, actor: Actor): Promise<void> {
  const list = await (await lists()).findOne({ id, ...accountFilter() })
  if (!list) throw new ListError('List not found. It may have been deleted.', 404)
  if (!canEditList(list, actor)) throw new ListError('Only the list owner or an administrator can change this list.', 403)

  const set: Record<string, unknown> = {}
  if (patch.name !== undefined) {
    const name = patch.name.trim()
    if (!name) throw new ListError('Give the list a name.')
    if (name !== list.name) await assertNameFree(name, id).catch((e) => { throw new ListError(e.message) })
    set.name = name
  }
  if (patch.description !== undefined) set.description = patch.description.trim().slice(0, 500)
  if (patch.tags !== undefined) set.tags = normaliseTags(patch.tags)
  if (patch.ownerId !== undefined && patch.ownerId !== list.ownerId) {
    await requireOwnerExists(patch.ownerId)
    set.ownerId = patch.ownerId
  }
  if (Object.keys(set).length === 0) return
  set.updatedAt = new Date().toISOString()
  await (await lists()).updateOne({ id }, { $set: set })
}

// --- Favourites (kept per signed-in user) ---------------------------------------------------

export async function setFavorite(listId: string, favorite: boolean, actor: Actor): Promise<void> {
  const list = await (await lists()).findOne({ id: listId, ...accountFilter() })
  if (!list) throw new ListError('List not found. It may have been deleted.', 404)
  const coll = await favorites()
  if (favorite) {
    await coll.updateOne(
      { userId: actor.id, listId },
      { $setOnInsert: { userId: actor.id, listId, createdAt: new Date().toISOString() } },
      { upsert: true },
    )
  } else {
    await coll.deleteOne({ userId: actor.id, listId })
  }
}

// --- Bulk -----------------------------------------------------------------------------------

export type BulkSelection = { ids?: string[]; filter?: ListQueryInput }

/** "These lists" or "every list matching this filter" (select-all across pages). */
export async function resolveSelection(sel: BulkSelection, actor: Actor): Promise<string[]> {
  if (sel.filter) return (await queryLists({ ...sel.filter, page: 1, pageSize: 200 }, actor)).ids
  const wanted = [...new Set(sel.ids ?? [])]
  if (wanted.length === 0) throw new ListError('Select at least one list.')
  const known = await (await lists()).find({ id: { $in: wanted }, ...accountFilter() }, { projection: { id: 1 } }).toArray()
  return known.map((k) => k.id)
}

export interface BulkResult {
  done: number
  /** Lists left alone because the signed-in user may not change them. */
  notAllowed: number
  /** Lists that were no longer there. */
  missing: number
}

async function splitAllowed(ids: string[], actor: Actor) {
  const docs = await (await lists()).find({ id: { $in: ids }, ...accountFilter() }).toArray()
  const allowed = docs.filter((d) => canEditList(d, actor))
  return { allowed, notAllowed: docs.length - allowed.length, missing: ids.length - docs.length }
}

export async function bulkDelete(
  ids: string[],
  opts: { deleteContacts: boolean },
  actor: Actor,
): Promise<BulkResult> {
  const { allowed, notAllowed, missing } = await splitAllowed(ids, actor)
  let done = 0
  for (const l of allowed) if (await deleteList(l.id, { deleteContacts: opts.deleteContacts })) done += 1
  return { done, notAllowed, missing }
}

export async function bulkUpdate(
  ids: string[],
  patch: { description?: string; addTags?: string[]; removeTags?: string[] },
  actor: Actor,
): Promise<BulkResult> {
  const { allowed, notAllowed, missing } = await splitAllowed(ids, actor)
  const add = normaliseTags(patch.addTags ?? [])
  const drop = new Set((patch.removeTags ?? []).map((t) => t.trim().toLowerCase()))
  const coll = await lists()
  const now = new Date().toISOString()
  for (const l of allowed) {
    const set: Record<string, unknown> = { updatedAt: now }
    if (patch.description !== undefined) set.description = patch.description.trim().slice(0, 500)
    if (add.length > 0 || drop.size > 0) {
      set.tags = normaliseTags([...(l.tags ?? []).filter((t) => !drop.has(t.toLowerCase())), ...add])
    }
    await coll.updateOne({ id: l.id }, { $set: set })
  }
  return { done: allowed.length, notAllowed, missing }
}

export async function bulkChangeOwner(ids: string[], ownerId: string, actor: Actor): Promise<BulkResult> {
  await requireOwnerExists(ownerId)
  const { allowed, notAllowed, missing } = await splitAllowed(ids, actor)
  const now = new Date().toISOString()
  await (await lists()).updateMany({ id: { $in: allowed.map((a) => a.id) } }, { $set: { ownerId, updatedAt: now } })
  return { done: allowed.length, notAllowed, missing }
}

export async function bulkFavorite(ids: string[], favorite: boolean, actor: Actor): Promise<BulkResult> {
  const known = await resolveSelection({ ids }, actor)
  for (const id of known) await setFavorite(id, favorite, actor)
  return { done: known.length, notAllowed: 0, missing: ids.length - known.length }
}

// --- Export ---------------------------------------------------------------------------------

/** One row per list: details, owner, counts, dates (IST). UTF-8 with a BOM so Excel opens it cleanly. */
export async function listsToCsv(ids: string[], actor: Actor): Promise<string> {
  const { rows } = await allRows(actor)
  const want = new Set(ids)
  const picked = rows.filter((r) => want.has(r.id))
  let csv = '﻿' + csvRow(['List name', 'Description', 'Owner', 'Tags', 'Contacts', 'Invalid addresses', 'Unsubscribed contacts', 'Created on', 'Last updated'])
  for (const r of sortRows(picked, 'name_asc')) {
    const c = formatCreated(r.createdAt)
    const u = formatCreated(r.updatedAt)
    csv += csvRow([r.name, r.description, r.ownerName, r.tags.join('; '), r.contactCount, r.invalidCount, r.unsubscribedCount, `${c.date} ${c.time}`, `${u.date} ${u.time}`])
  }
  return csv
}
