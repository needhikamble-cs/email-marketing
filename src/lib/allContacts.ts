import { categoryFilter, type PublicCategory } from './categories'
import { csvRow } from './csvLog'
import { col } from './db'
import { formatCreated, guessContactColumns, type ContactColumns } from './listFilters'
import { ownerName, userNames } from './listsManage'
import { accountFilter, type Contact, type ContactList } from './lists'
import type { MessageDoc } from './messages'
import { loadSuppressionSet } from './suppression'

/**
 * The All contacts table: every contact across every list (plus contacts whose list was deleted),
 * filtered, sorted and paged on the server. The Company / First name / Last name / Mobile columns are
 * not stored on the contact: they are read from the list's own columns by name (listFilters.ts).
 */

export type AllContactsStatus = 'all' | 'unsubscribed' | 'invalid' | 'detached'
export const STATUS_VALUES: AllContactsStatus[] = ['all', 'unsubscribed', 'invalid', 'detached']

export const CONTACT_SORT_KEYS = ['email', 'company', 'firstName', 'lastName', 'mobile', 'list', 'created'] as const
export type ContactSortKey = (typeof CONTACT_SORT_KEYS)[number]
export const parseContactSort = (v: unknown): ContactSortKey =>
  (CONTACT_SORT_KEYS as readonly string[]).includes(v as string) ? (v as ContactSortKey) : 'email'

/** What a contact did with campaign emails. Read from the send records, matched by address. */
export const ACTIVITY_KEYS = ['opened', 'clicked', 'bounced'] as const
export type ActivityKey = (typeof ACTIVITY_KEYS)[number]
export const parseActivity = (csv: string | null): ActivityKey[] =>
  (csv ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is ActivityKey => (ACTIVITY_KEYS as readonly string[]).includes(s))

export interface AllContactsQuery {
  q?: string
  listId?: string
  status?: AllContactsStatus
  /** User ids, or "none" for lists with no owner. Contacts whose list was deleted have no owner. */
  owners?: string[]
  /** List tags. A contact matches if its list carries any of them. */
  tags?: string[]
  /** Topic (category) ids, or UNCATEGORISED. A contact matches if it carries any of them. */
  topics?: string[]
  activity?: ActivityKey[]
  sort?: string
  dir?: string
  page?: number
  pageSize?: number
}

export interface AllContactRow {
  id: string
  email: string
  /** The first few other values of the contact, joined (used by the "add existing contacts" picker). */
  details: string
  company: string
  firstName: string
  lastName: string
  mobile: string
  valid: boolean
  suppressed: boolean
  unsubscribed: boolean
  /** The list this record is in. Null when the list was deleted (the contact was kept). */
  listId: string | null
  /** The list id stored on the contact (the old one, when its list was deleted). */
  contactListId: string
  listName: string
  ownerName: string
  detached: boolean
  /** How many lists currently hold this address. */
  listCount: number
  categoryIds: string[]
  createdAt: string
}

const lists = () => col<ContactList>('lists')
const contacts = () => col<Contact>('contacts')
const messages = () => col<MessageDoc>('messages')

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const COLLATOR = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

const csvList = (v: string | null) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean)

/** The All contacts filters as a query object. Shared by the table and the CSV export. */
export function allContactsQueryFromParams(p: URLSearchParams): AllContactsQuery {
  const status = p.get('status') as AllContactsStatus | null
  return {
    q: p.get('q') ?? '',
    listId: p.get('listId') || undefined,
    status: status && STATUS_VALUES.includes(status) ? status : 'all',
    owners: csvList(p.get('owners')),
    tags: csvList(p.get('tags')),
    topics: csvList(p.get('topics')),
    activity: parseActivity(p.get('activity')),
    sort: p.get('sort') ?? undefined,
    dir: p.get('dir') ?? undefined,
    page: Number(p.get('page') ?? 1),
    pageSize: Number(p.get('pageSize') ?? 25),
  }
}

interface Scope {
  filter: Record<string, unknown>
  listDocs: ContactList[]
  byId: Map<string, ContactList>
  liveIds: string[]
}

async function buildScope(opts: AllContactsQuery): Promise<Scope> {
  const listDocs = await (await lists()).find(accountFilter(), { projection: { _id: 0 } }).toArray()
  const byId = new Map(listDocs.map((l) => [l.id, l]))
  const liveIds = listDocs.map((l) => l.id)
  const and: Record<string, unknown>[] = []

  const owners = new Set(opts.owners ?? [])
  const tags = new Set((opts.tags ?? []).map((t) => t.toLowerCase()))
  if (owners.size > 0 || tags.size > 0) {
    const ids = listDocs
      .filter(
        (l) =>
          (owners.size === 0 || owners.has(l.ownerId ?? 'none')) &&
          (tags.size === 0 || (l.tags ?? []).some((t) => tags.has(t.toLowerCase()))),
      )
      .map((l) => l.id)
    and.push({ listId: { $in: ids } })
  } else {
    // This account's lists, plus contacts whose list was deleted (they carry detachedFrom).
    and.push({ $or: [{ listId: { $in: liveIds } }, { detachedFrom: { $exists: true } }] })
  }

  const q = opts.q?.trim().toLowerCase()
  if (q) and.push({ search: { $regex: escapeRegex(q) } })
  if (opts.listId) and.push({ listId: opts.listId })
  if (opts.status === 'unsubscribed') and.push({ subscriptionStatus: 'unsubscribed' })
  if (opts.status === 'invalid') and.push({ valid: false })
  if (opts.status === 'detached') and.push({ detachedFrom: { $exists: true } })

  const byTopic = categoryFilter(opts.topics ?? [])
  if (byTopic) and.push(byTopic)

  if (opts.activity && opts.activity.length > 0) {
    const conds = opts.activity.map((a) =>
      a === 'opened'
        ? { $or: [{ openCount: { $gt: 0 } }, { clickCount: { $gt: 0 } }] }
        : a === 'clicked'
          ? { clickCount: { $gt: 0 } }
          : { bounce: { $exists: true } },
    )
    const emails = await (await messages())
      .aggregate<{ _id: string }>([
        { $match: conds.length === 1 ? conds[0] : { $or: conds } },
        { $group: { _id: { $toLower: '$email' } } },
      ])
      .toArray()
    and.push({ email: { $in: emails.map((e) => e._id) } })
  }

  return { filter: { $and: and }, listDocs, byId, liveIds }
}

type Slim = Pick<Contact, 'id' | 'listId' | 'email' | 'values' | 'detachedFrom'>

/** Reads the four derived columns of a contact, using the column names of its list. */
function columnReader(byId: Map<string, ContactList>) {
  const cache = new Map<string, ContactColumns>()
  const colsFor = (d: Slim): ContactColumns => {
    let c = cache.get(d.listId)
    if (!c) {
      const list = byId.get(d.listId)
      const headers = list?.headers ?? d.detachedFrom?.headers ?? Object.keys(d.values)
      c = guessContactColumns(headers, list?.emailColumn ?? d.detachedFrom?.emailColumn)
      cache.set(d.listId, c)
    }
    return c
  }
  const read = (d: Slim, which: keyof ContactColumns) => {
    const header = colsFor(d)[which]
    return header ? (d.values[header] ?? '').trim() : ''
  }
  return { read }
}

export async function queryAllContacts(opts: AllContactsQuery, actor?: { id: string; role: 'admin' | 'user' }) {
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 25))
  const page = Math.max(1, opts.page ?? 1)
  const sort = parseContactSort(opts.sort)
  const dir = opts.dir === 'desc' ? -1 : 1
  const coll = await contacts()
  const { filter, listDocs, byId, liveIds } = await buildScope(opts)
  const names = (await userNames()).names
  const reader = columnReader(byId)

  const total = await coll.countDocuments(filter)
  let docs: Contact[]
  if (sort === 'email' || sort === 'created') {
    docs = await coll
      .find(filter, { projection: { _id: 0 } })
      .sort(sort === 'email' ? { email: dir, listId: 1 } : { createdAt: dir, email: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray()
  } else {
    // Company, names, mobile and list name are not stored on the contact, so they are sorted here.
    const slim = await coll
      .find(filter, { projection: { _id: 0, id: 1, listId: 1, email: 1, values: 1, detachedFrom: 1 } })
      .toArray()
    const keyOf = (d: Slim) =>
      sort === 'list' ? (byId.get(d.listId)?.name ?? d.detachedFrom?.listName ?? '') : reader.read(d, sort)
    const keyed = slim.map((d) => ({ d, k: keyOf(d) }))
    keyed.sort((a, b) => {
      if (!a.k && b.k) return 1 // blanks always last
      if (a.k && !b.k) return -1
      return COLLATOR.compare(a.k, b.k) * dir || COLLATOR.compare(a.d.email, b.d.email)
    })
    const ids = keyed.slice((page - 1) * pageSize, page * pageSize).map((x) => x.d.id)
    const full = await coll.find({ id: { $in: ids } }, { projection: { _id: 0 } }).toArray()
    const byContact = new Map(full.map((c) => [c.id, c]))
    docs = ids.map((id) => byContact.get(id)).filter(Boolean) as Contact[]
  }

  const emails = [...new Set(docs.map((d) => d.email))]
  const counts = await coll
    .aggregate<{ _id: string; n: number }>([
      { $match: { email: { $in: emails }, listId: { $in: liveIds } } },
      { $group: { _id: '$email', n: { $sum: 1 } } },
    ])
    .toArray()
  const nByEmail = new Map(counts.map((c) => [c._id, c.n]))
  const suppressed = await loadSuppressionSet()

  const rows: AllContactRow[] = docs.map((d) =>
    toRow(d, byId, names, reader.read, suppressed, nByEmail.get(d.email) ?? 0),
  )

  const base = { $or: [{ listId: { $in: liveIds } }, { detachedFrom: { $exists: true } }] }
  const [everyone, detached, unsubscribed, invalid] = await Promise.all([
    coll.countDocuments(base),
    coll.countDocuments({ detachedFrom: { $exists: true } }),
    coll.countDocuments({ listId: { $in: liveIds }, subscriptionStatus: 'unsubscribed' }),
    coll.countDocuments({ $and: [base, { valid: false }] }),
  ])

  // Filter choices: who owns lists, and which tags lists carry.
  const ownerLists = new Map<string, number>()
  const tagSet = new Map<string, string>()
  for (const l of listDocs) {
    const id = l.ownerId ?? 'none'
    ownerLists.set(id, (ownerLists.get(id) ?? 0) + 1)
    for (const t of l.tags ?? []) if (!tagSet.has(t.toLowerCase())) tagSet.set(t.toLowerCase(), t)
  }
  const owners = [...ownerLists.entries()]
    .map(([id, n]) => ({ id, name: id === 'none' ? 'Unassigned' : ownerName(id, names), lists: n }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const tags = [...tagSet.values()].sort((a, b) => a.localeCompare(b))

  return {
    contacts: rows,
    total,
    page,
    pageSize,
    totals: { all: everyone, detached, unsubscribed, invalid },
    facets: { owners, tags },
    me: actor ?? null,
  }
}

function toRow(
  d: Contact,
  byId: Map<string, ContactList>,
  names: Map<string, string>,
  read: (d: Slim, which: keyof ContactColumns) => string,
  suppressed: Set<string>,
  listCount: number,
): AllContactRow {
  const list = byId.get(d.listId)
  const emailCol = list?.emailColumn ?? d.detachedFrom?.emailColumn
  const details = Object.entries(d.values)
    .filter(([h, v]) => h !== emailCol && v)
    .slice(0, 3)
    .map(([, v]) => v)
    .join(' · ')
  return {
    id: d.id,
    email: d.email,
    details,
    company: read(d, 'company'),
    firstName: read(d, 'firstName'),
    lastName: read(d, 'lastName'),
    mobile: read(d, 'mobile'),
    valid: d.valid,
    suppressed: suppressed.has(d.email),
    unsubscribed: d.subscriptionStatus === 'unsubscribed',
    listId: list ? list.id : null,
    contactListId: d.listId,
    listName: list?.name ?? d.detachedFrom?.listName ?? '(deleted list)',
    ownerName: list ? ownerName(list.ownerId, names) : '',
    detached: !list,
    listCount,
    categoryIds: d.categoryIds ?? [],
    createdAt: d.createdAt,
  }
}

export const MAX_EXPORT_ROWS = 100_000

/** Every contact matching the filters, as a CSV for Excel (UTF-8 with BOM). */
export async function allContactsToCsv(opts: AllContactsQuery): Promise<{ csv: string; count: number }> {
  const coll = await contacts()
  const { filter, byId } = await buildScope(opts)
  const names = (await userNames()).names
  const reader = columnReader(byId)
  const suppressed = await loadSuppressionSet()
  const topics = new Map(
    (await (await col<PublicCategory>('categories')).find({}, { projection: { _id: 0 } }).toArray()).map((c) => [c.id, c.name]),
  )
  const docs = await coll
    .find(filter, { projection: { _id: 0 } })
    .sort({ email: 1, listId: 1 })
    .limit(MAX_EXPORT_ROWS)
    .toArray()

  let csv =
    '\uFEFF' +
    csvRow(['Contact Email', 'Company Name', 'First Name', 'Last Name', 'Mobile', 'List', 'List Owner', 'Topics', 'Status', 'Added On'])
  for (const d of docs) {
    const r = toRow(d, byId, names, reader.read, suppressed, 0)
    const status = r.unsubscribed ? 'Unsubscribed' : r.suppressed ? 'Do-not-send' : !r.valid ? 'Invalid address' : 'Active'
    csv += csvRow([
      r.email,
      r.company,
      r.firstName,
      r.lastName,
      r.mobile,
      r.detached ? 'Not in any list' : r.listName,
      r.ownerName,
      r.categoryIds.map((id) => topics.get(id)).filter(Boolean).join('; '),
      status,
      formatCreated(r.createdAt).date,
    ])
  }
  return { csv, count: docs.length }
}
