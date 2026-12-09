import crypto from 'node:crypto'

import { assertCategoriesExist, categoryFilter } from './categories'
import { csvRow } from './csvLog'
import { col } from './db'
import {
  DEFAULT_EMAIL_COLUMN,
  DEFAULT_HEADERS,
  matchColumns,
  newColumns,
  normaliseTags,
} from './listFilters'
import { isValidEmail } from './mapping'
import { loadSuppressionSet } from './suppression'

/**
 * One organisation uses this deployment, so every list carries the same account id. It is still
 * stamped on every list and used in every query, so a second account could be added without
 * lists leaking between them. Lists saved before this field existed count as the default account.
 */
export const accountId = () => process.env.ACCOUNT_ID?.trim() || 'default'
export const accountFilter = () =>
  accountId() === 'default'
    ? { $or: [{ accountId: 'default' }, { accountId: { $exists: false } }] }
    : { accountId: accountId() }

/**
 * Saved contact lists. A contact keeps its values under the ORIGINAL sheet
 * column names, so a saved list feeds the existing mapping / validation / send
 * pipeline exactly like an uploaded sheet does.
 */

export const MAX_LIST_ROWS = 20_000

export interface ContactList {
  id: string
  name: string
  headers: string[]
  /** Which column holds the recipient address. */
  emailColumn: string
  sheetFilename: string
  /** What the list is for. */
  description?: string
  /** Staff user who owns the list. Missing on lists saved before owners existed. */
  ownerId?: string
  tags?: string[]
  accountId?: string
  createdAt: string
  updatedAt: string
}

export interface ContactListSummary extends ContactList {
  contactCount: number
  invalidCount: number
}

export interface Contact {
  id: string
  listId: string
  seq: number
  /** Lowercased address, derived from values[emailColumn]. */
  email: string
  valid: boolean
  values: Record<string, string>
  /** Lowercased text of all values, for the search box. */
  search: string
  /** Category ids. Missing on contacts saved before categories existed. */
  categoryIds?: string[]
  /** Set when this person unsubscribed from a campaign email. Cleared if they are taken off do-not-send. */
  subscriptionStatus?: 'unsubscribed'
  unsubscribedAt?: string
  /**
   * Set when the list this contact was in was deleted. The contact is kept (never mailed, because
   * a campaign needs a list), and can be added to another list from the All contacts page.
   */
  detachedFrom?: { listId: string; listName: string; headers: string[]; emailColumn: string; at: string }
  createdAt: string
  updatedAt: string
}

export type PublicContact = Pick<Contact, 'id' | 'email' | 'valid' | 'values' | 'updatedAt'> & {
  categoryIds: string[]
  /** On the do-not-send list (unsubscribed, bounced or added by hand). Never mailed. */
  suppressed: boolean
  unsubscribed: boolean
}

const lists = () => col<ContactList>('lists')
const contacts = () => col<Contact>('contacts')

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())

function buildContact(
  list: Pick<ContactList, 'id' | 'headers' | 'emailColumn'>,
  rawValues: Record<string, unknown>,
  seq: number,
  now: string,
  id: string = crypto.randomUUID(),
): Contact {
  const values: Record<string, string> = {}
  for (const h of list.headers) values[h] = clean(rawValues[h])
  const email = values[list.emailColumn].toLowerCase()
  return {
    id,
    listId: list.id,
    seq,
    email,
    valid: isValidEmail(email),
    values,
    search: Object.values(values).join(' ').toLowerCase(),
    createdAt: now,
    updatedAt: now,
  }
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export async function listLists(): Promise<ContactListSummary[]> {
  const all = await (await lists()).find(accountFilter(), { projection: { _id: 0 } }).toArray()
  const counts = await (await contacts())
    .aggregate<{ _id: string; total: number; invalid: number }>([
      {
        $group: {
          _id: '$listId',
          total: { $sum: 1 },
          invalid: { $sum: { $cond: ['$valid', 0, 1] } },
        },
      },
    ])
    .toArray()
  const byId = new Map(counts.map((c) => [c._id, c]))
  return all
    .map((l) => ({
      ...l,
      contactCount: byId.get(l.id)?.total ?? 0,
      invalidCount: byId.get(l.id)?.invalid ?? 0,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getList(id: string): Promise<ContactList | null> {
  return (await lists()).findOne({ id, ...accountFilter() }, { projection: { _id: 0 } })
}

export async function assertNameFree(name: string, exceptId?: string) {
  const dup = await (await lists()).findOne({
    ...accountFilter(),
    name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' },
    ...(exceptId ? { id: { $ne: exceptId } } : {}),
  })
  if (dup) throw new Error(`A list called "${name}" already exists. Choose a different name.`)
}

export interface CreateListInput {
  name: string
  /** May be empty only with allowEmpty (a new list with no contacts yet). */
  headers: string[]
  emailColumn: string
  sheetFilename?: string
  rows: Record<string, unknown>[]
  /** Applied to every contact imported. */
  categoryIds?: string[]
  description?: string
  ownerId?: string
  tags?: string[]
  /** Create the list even with no rows. Contacts are added afterwards. */
  allowEmpty?: boolean
}

export interface ImportReport {
  imported: number
  skippedBlankEmail: number
  skippedDuplicate: number
  /** Kept in the list but flagged: the address does not look valid. */
  invalid: number
}

export async function createList(
  input: CreateListInput,
): Promise<{ list: ContactList; report: ImportReport }> {
  const name = input.name.trim()
  if (!name) throw new Error('Give the list a name.')
  const emptyStart = Boolean(input.allowEmpty) && input.rows.length === 0
  if (emptyStart && input.headers.length === 0) {
    input = { ...input, headers: [...DEFAULT_HEADERS], emailColumn: DEFAULT_EMAIL_COLUMN }
  }
  if (!input.headers.includes(input.emailColumn)) {
    throw new Error('Choose which column holds the email address.')
  }
  if (input.rows.length === 0 && !emptyStart) throw new Error('There are no contacts to save.')
  if (input.rows.length > MAX_LIST_ROWS) {
    throw new Error(
      `This sheet has ${input.rows.length.toLocaleString('en-IN')} rows, above the ` +
        `${MAX_LIST_ROWS.toLocaleString('en-IN')} limit for one list. Split it into smaller lists.`,
    )
  }
  await assertNameFree(name)
  const categoryIds = await assertCategoriesExist(input.categoryIds)

  const now = new Date().toISOString()
  const list: ContactList = {
    id: crypto.randomUUID(),
    name,
    headers: input.headers,
    emailColumn: input.emailColumn,
    sheetFilename: input.sheetFilename ?? '',
    description: (input.description ?? '').trim().slice(0, 500),
    ...(input.ownerId ? { ownerId: input.ownerId } : {}),
    tags: normaliseTags(input.tags),
    accountId: accountId(),
    createdAt: now,
    updatedAt: now,
  }

  const report: ImportReport = { imported: 0, skippedBlankEmail: 0, skippedDuplicate: 0, invalid: 0 }
  const seen = new Set<string>()
  const docs: Contact[] = []
  for (const row of input.rows) {
    const contact = buildContact(list, row, docs.length, now)
    contact.categoryIds = [...categoryIds]
    if (!contact.email) {
      report.skippedBlankEmail += 1
    } else if (seen.has(contact.email)) {
      report.skippedDuplicate += 1
    } else {
      seen.add(contact.email)
      if (!contact.valid) report.invalid += 1
      docs.push(contact)
    }
  }
  if (docs.length === 0 && !emptyStart) throw new Error('No row has an email address in the column you chose.')
  docs.forEach((d, i) => (d.seq = i))
  report.imported = docs.length

  await (await lists()).insertOne({ ...list })
  try {
    const coll = await contacts()
    for (let i = 0; i < docs.length; i += 1000) await coll.insertMany(docs.slice(i, i + 1000))
  } catch (err) {
    // Do not leave a half-imported list behind.
    await deleteList(list.id, { deleteContacts: true })
    throw err
  }
  return { list, report }
}

export async function renameList(id: string, rawName: string): Promise<ContactList> {
  const name = rawName.trim()
  if (!name) throw new Error('Give the list a name.')
  await assertNameFree(name, id)
  const res = await (await lists()).findOneAndUpdate(
    { id },
    { $set: { name, updatedAt: new Date().toISOString() } },
    { returnDocument: 'after', projection: { _id: 0 } },
  )
  if (!res) throw new Error('List not found.')
  return res
}

/**
 * Removes the list. Its contacts are KEPT by default (flagged as "detached" so the All contacts page
 * can show them and add them to another list); they are deleted only when deleteContacts is true.
 */
export async function deleteList(id: string, opts: { deleteContacts?: boolean } = {}): Promise<boolean> {
  const list = await (await lists()).findOne({ id, ...accountFilter() })
  if (!list) return false
  const coll = await contacts()
  if (opts.deleteContacts) {
    await coll.deleteMany({ listId: id })
  } else {
    await coll.updateMany(
      { listId: id },
      {
        $set: {
          detachedFrom: {
            listId: list.id,
            listName: list.name,
            headers: list.headers,
            emailColumn: list.emailColumn,
            at: new Date().toISOString(),
          },
        },
      },
    )
  }
  const res = await (await lists()).deleteOne({ id })
  await (await col('list_favorites')).deleteMany({ listId: id })
  return res.deletedCount > 0
}

async function touch(listId: string) {
  await (await lists()).updateOne({ id: listId }, { $set: { updatedAt: new Date().toISOString() } })
}

export interface ContactQuery {
  listId: string
  q?: string
  filter?: 'all' | 'invalid'
  /** Category ids (or UNCATEGORISED). A contact matches if it carries any of them. */
  categoryIds?: string[]
  page?: number
  pageSize?: number
}

const toPublic = (c: Contact, suppressed = false): PublicContact => ({
  id: c.id,
  email: c.email,
  valid: c.valid,
  values: c.values,
  updatedAt: c.updatedAt,
  categoryIds: c.categoryIds ?? [],
  suppressed,
  unsubscribed: c.subscriptionStatus === 'unsubscribed',
})

export async function queryContacts(query: ContactQuery) {
  const pageSize = Math.min(200, Math.max(1, query.pageSize ?? 50))
  const page = Math.max(1, query.page ?? 1)
  const filter: Record<string, unknown> = { listId: query.listId }
  const q = query.q?.trim().toLowerCase()
  if (q) filter.search = { $regex: escapeRegex(q) }
  if (query.filter === 'invalid') filter.valid = false
  const byCategory = query.categoryIds ? categoryFilter(query.categoryIds) : null
  if (byCategory) Object.assign(filter, byCategory)

  const coll = await contacts()
  const [total, docs] = await Promise.all([
    coll.countDocuments(filter),
    coll
      .find(filter, { projection: { _id: 0 } })
      .sort({ seq: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
  ])
  const suppressed = await loadSuppressionSet()
  return { contacts: docs.map((d) => toPublic(d, suppressed.has(d.email))), total, page, pageSize }
}

async function requireList(listId: string): Promise<ContactList> {
  const list = await getList(listId)
  if (!list) throw new Error('List not found. It may have been deleted.')
  return list
}

async function assertEmailFree(list: ContactList, email: string, exceptId?: string) {
  if (!email) throw new Error('The email address cannot be blank.')
  const dup = await (await contacts()).findOne({
    listId: list.id,
    email,
    ...(exceptId ? { id: { $ne: exceptId } } : {}),
  })
  if (dup) throw new Error(`${email} is already in this list.`)
}

export async function addContact(
  listId: string,
  values: Record<string, unknown>,
  categoryIds?: string[],
) {
  const list = await requireList(listId)
  const ids = await assertCategoriesExist(categoryIds)
  const coll = await contacts()
  const last = await coll.find({ listId }).sort({ seq: -1 }).limit(1).next()
  const contact = buildContact(list, values, (last?.seq ?? -1) + 1, new Date().toISOString())
  contact.categoryIds = ids
  await assertEmailFree(list, contact.email)
  await coll.insertOne({ ...contact })
  await touch(listId)
  return toPublic(contact)
}

/** `categoryIds` undefined = leave the contact's categories as they are. */
export async function updateContact(
  listId: string,
  id: string,
  values: Record<string, unknown>,
  categoryIds?: string[],
) {
  const list = await requireList(listId)
  const ids = categoryIds === undefined ? undefined : await assertCategoriesExist(categoryIds)
  const coll = await contacts()
  const existing = await coll.findOne({ listId, id })
  if (!existing) throw new Error('Contact not found.')
  const next = buildContact(list, values, existing.seq, new Date().toISOString(), id)
  await assertEmailFree(list, next.email, id)
  await coll.updateOne(
    { listId, id },
    {
      $set: {
        email: next.email,
        valid: next.valid,
        values: next.values,
        search: next.search,
        updatedAt: next.updatedAt,
        ...(ids ? { categoryIds: ids } : {}),
      },
    },
  )
  await touch(listId)
  return toPublic({
    ...next,
    createdAt: existing.createdAt,
    categoryIds: ids ?? existing.categoryIds ?? [],
  })
}

export async function deleteContact(listId: string, id: string): Promise<boolean> {
  const res = await (await contacts()).deleteOne({ listId, id })
  if (res.deletedCount > 0) await touch(listId)
  return res.deletedCount > 0
}

/** Every contact's values in original order — the shape a campaign uses as its "rows". */
export async function getListRows(listId: string) {
  const list = await requireList(listId)
  const docs = await (await contacts())
    .find({ listId }, { projection: { _id: 0, values: 1 } })
    .sort({ seq: 1 })
    .toArray()
  return { list, rows: docs.map((d) => d.values) }
}

/** UTF-8 with BOM so Excel opens it cleanly. */
export async function listToCsv(listId: string): Promise<{ name: string; csv: string }> {
  const { list, rows } = await getListRows(listId)
  let csv = '\uFEFF' + csvRow(list.headers)
  for (const row of rows) csv += csvRow(list.headers.map((h) => row[h] ?? ''))
  return { name: list.name, csv }
}


// ---------------------------------------------------------------------------------------------
// Membership: importing into, copying between, and removing from lists
// ---------------------------------------------------------------------------------------------

export interface MembershipReport {
  added: number
  skippedBlankEmail: number
  /** Address already in the list (or repeated in the file). Not added again. */
  skippedDuplicate: number
  invalid: number
  /** Columns the file had that the list did not: added to the list. */
  addedColumns: string[]
}

async function nextSeq(listId: string): Promise<number> {
  const last = await (await contacts()).find({ listId }).sort({ seq: -1 }).limit(1).next()
  return (last?.seq ?? -1) + 1
}

async function assertRoom(list: ContactList, adding: number) {
  const have = await (await contacts()).countDocuments({ listId: list.id })
  if (have + adding > MAX_LIST_ROWS) {
    throw new Error(
      `This would take "${list.name}" to ${(have + adding).toLocaleString('en-IN')} contacts, above the ` +
        `${MAX_LIST_ROWS.toLocaleString('en-IN')} limit for one list.`,
    )
  }
}

/** Adds the rows of an uploaded sheet to an existing list. Columns are matched by name. */
export async function importIntoList(
  listId: string,
  headers: string[],
  rows: Record<string, unknown>[],
  emailColumn: string,
  categoryIds?: string[],
): Promise<{ list: ContactList; report: MembershipReport }> {
  const list = await requireList(listId)
  if (!headers.includes(emailColumn)) throw new Error('Choose which column holds the email address.')
  if (rows.length === 0) throw new Error('The file has no rows to import.')
  const ids = await assertCategoriesExist(categoryIds)

  const addedColumns = newColumns(list.headers, headers)
  const target = { ...list, headers: [...list.headers, ...addedColumns] }
  const map = matchColumns(target.headers, headers)
  map[list.emailColumn] = emailColumn

  const coll = await contacts()
  const existing = new Set(await coll.distinct('email', { listId }))
  const report: MembershipReport = { added: 0, skippedBlankEmail: 0, skippedDuplicate: 0, invalid: 0, addedColumns }
  const now = new Date().toISOString()
  let seq = await nextSeq(listId)
  const docs: Contact[] = []
  for (const row of rows) {
    const raw: Record<string, unknown> = {}
    for (const h of target.headers) raw[h] = map[h] !== undefined ? row[map[h]] : ''
    const c = buildContact(target, raw, seq, now)
    if (!c.email) {
      report.skippedBlankEmail += 1
      continue
    }
    if (existing.has(c.email)) {
      report.skippedDuplicate += 1
      continue
    }
    existing.add(c.email)
    c.categoryIds = [...ids]
    if (!c.valid) report.invalid += 1
    docs.push(c)
    seq += 1
  }
  report.added = docs.length
  await assertRoom(list, docs.length)
  if (addedColumns.length > 0) {
    await (await lists()).updateOne({ id: listId }, { $set: { headers: target.headers } })
  }
  for (let i = 0; i < docs.length; i += 1000) await coll.insertMany(docs.slice(i, i + 1000))
  await touch(listId)
  return { list: { ...target, updatedAt: now }, report }
}

/**
 * Adds copies of existing contacts to a list: the ones with these ids (from any list, or detached),
 * or every contact of another list. A contact can sit in many lists; each list keeps its own record,
 * so a change to one list never touches another. Their categories and unsubscribed status come along.
 */
export async function addExistingContacts(
  listId: string,
  source: { contactIds?: string[]; fromListId?: string },
): Promise<MembershipReport> {
  const list = await requireList(listId)
  const coll = await contacts()
  const filter = source.fromListId ? { listId: source.fromListId } : { id: { $in: source.contactIds ?? [] } }
  if (!source.fromListId && (source.contactIds ?? []).length === 0) throw new Error('Choose at least one contact.')
  if (source.fromListId && source.fromListId === listId) throw new Error('Choose a different list to copy from.')
  const found = await coll.find(filter, { projection: { _id: 0 } }).sort({ listId: 1, seq: 1 }).toArray()
  if (found.length === 0) throw new Error('No matching contacts were found.')

  const existing = new Set(await coll.distinct('email', { listId }))
  const report: MembershipReport = { added: 0, skippedBlankEmail: 0, skippedDuplicate: 0, invalid: 0, addedColumns: [] }
  const now = new Date().toISOString()
  let seq = await nextSeq(listId)
  const docs: Contact[] = []
  for (const s of found) {
    if (!s.email) {
      report.skippedBlankEmail += 1
      continue
    }
    if (existing.has(s.email)) {
      report.skippedDuplicate += 1
      continue
    }
    existing.add(s.email)
    const map = matchColumns(list.headers, Object.keys(s.values))
    const raw: Record<string, unknown> = {}
    for (const h of list.headers) raw[h] = map[h] !== undefined ? s.values[map[h]] : ''
    raw[list.emailColumn] = s.email
    const c = buildContact(list, raw, seq, now)
    c.categoryIds = [...(s.categoryIds ?? [])]
    if (s.subscriptionStatus === 'unsubscribed') {
      c.subscriptionStatus = 'unsubscribed'
      if (s.unsubscribedAt) c.unsubscribedAt = s.unsubscribedAt
    }
    if (!c.valid) report.invalid += 1
    docs.push(c)
    seq += 1
  }
  report.added = docs.length
  await assertRoom(list, docs.length)
  for (let i = 0; i < docs.length; i += 1000) await coll.insertMany(docs.slice(i, i + 1000))
  if (docs.length > 0) await touch(listId)
  // A contact that was "not in any list" is moved into this list, not duplicated: the detached
  // record is dropped once its copy is safely stored. Contacts of live lists are never touched.
  const movedEmails = new Set(docs.map((d) => d.email))
  const orphanIds = found.filter((s) => s.detachedFrom && movedEmails.has(s.email)).map((s) => s.id)
  if (orphanIds.length > 0) await coll.deleteMany({ id: { $in: orphanIds }, detachedFrom: { $exists: true } })
  return report
}

/** Takes contacts out of THIS list only (ids), or every contact of it (ids undefined). Other lists keep theirs. */
export async function removeContacts(listId: string, ids?: string[]): Promise<number> {
  await requireList(listId)
  const filter = ids ? { listId, id: { $in: ids } } : { listId }
  const res = await (await contacts()).deleteMany(filter)
  if (res.deletedCount > 0) await touch(listId)
  return res.deletedCount
}

// ---------------------------------------------------------------------------------------------
// All contacts (across every list, including contacts whose list was deleted)
// ---------------------------------------------------------------------------------------------

// The All contacts query (filters, sorting, export) lives in allContacts.ts.

/** Permanently deletes contacts that no longer belong to any list. Only these can be deleted this way. */
export async function deleteDetachedContacts(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const res = await (await contacts()).deleteMany({ id: { $in: ids }, detachedFrom: { $exists: true } })
  return res.deletedCount
}
