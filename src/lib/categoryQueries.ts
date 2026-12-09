import { categoryFilter, type PublicCategory } from './categories'
import { col } from './db'
import { MAX_LIST_ROWS, type Contact, type ContactList } from './lists'
import { autoMap, type AutoMapResult } from './mapping'
import { loadSuppressionSet } from './suppression'

/**
 * Anything that looks at contacts across several lists, by category.
 * (Per-list queries live in lists.ts.)
 */

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// --- Browse: the Contacts page category filter -------------------------------

export interface CategoryContact {
  id: string
  listId: string
  listName: string
  email: string
  valid: boolean
  /** On the do-not-send list (includes people who unsubscribed). */
  suppressed: boolean
  /** The first few non-empty values other than the email, for a quick "who is this". */
  details: string
  categoryIds: string[]
}

export async function queryContactsByCategory(opts: {
  categoryIds: string[]
  q?: string
  page?: number
  pageSize?: number
}) {
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 50))
  const page = Math.max(1, opts.page ?? 1)
  const filter: Record<string, unknown> = { ...(categoryFilter(opts.categoryIds) ?? {}) }
  const q = opts.q?.trim().toLowerCase()
  if (q) filter.search = { $regex: escapeRegex(q) }

  const coll = await col<Contact>('contacts')
  const [total, docs] = await Promise.all([
    coll.countDocuments(filter),
    coll
      .find(filter, { projection: { _id: 0 } })
      .sort({ listId: 1, seq: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
  ])

  const listIds = [...new Set(docs.map((d) => d.listId))]
  const lists = await (await col<ContactList>('lists'))
    .find({ id: { $in: listIds } }, { projection: { _id: 0 } })
    .toArray()
  const byId = new Map(lists.map((l) => [l.id, l]))
  const suppressed = await loadSuppressionSet()

  const contacts: CategoryContact[] = docs.map((d) => {
    const list = byId.get(d.listId)
    const details = Object.entries(d.values)
      .filter(([h, v]) => h !== list?.emailColumn && v)
      .slice(0, 3)
      .map(([, v]) => v)
      .join(' · ')
    return {
      id: d.id,
      listId: d.listId,
      listName: list?.name ?? '(deleted list)',
      email: d.email,
      valid: d.valid,
      suppressed: suppressed.has(d.email),
      details,
      categoryIds: d.categoryIds ?? [],
    }
  })
  return { contacts, total, page, pageSize }
}

// --- Campaign recipients ------------------------------------------------------

export interface RecipientStats {
  /** Contact records that carry at least one chosen category. */
  matched: number
  /** Same address already included (in this list or another). Counted once, the rest dropped. */
  duplicates: number
  /** Address does not look valid. */
  invalid: number
  /** On the do-not-send list or unsubscribed. */
  suppressed: number
  /** matched = duplicates + invalid + suppressed + recipients */
  recipients: number
}

export interface CategoryRecipients {
  headers: string[]
  emailColumn: string
  rows: Record<string, string>[]
  auto: AutoMapResult
  stats: RecipientStats
  /** Of the requested categories, the ones that still exist. */
  categories: PublicCategory[]
  /** Requested categories that no longer exist (deleted since the draft was saved). */
  missingCategoryIds: string[]
}

/**
 * Turns "these categories" into the same rows + headers shape an uploaded sheet
 * has, so the rest of the campaign flow (mapping, validation, sending) is
 * unchanged.
 *
 * Contacts come from different lists with different columns, so:
 *  - the recipient address goes in ONE column. If every list calls it the same
 *    thing that name is kept; otherwise it is called "Email".
 *  - the other columns are the union of all lists' columns, blank where a list
 *    does not have one.
 *
 * Left out, so they are never mailed: invalid addresses, addresses on the
 * do-not-send list (unsubscribes are stored there too), and repeats. When the
 * same address is in two lists, one row is kept and its blank fields are filled
 * from the other. The send itself checks the do-not-send list again.
 */
export async function resolveCategoryRecipients(
  requestedIds: string[],
  placeholders: string[] = [],
): Promise<CategoryRecipients> {
  const ids = [...new Set(requestedIds.filter((i) => typeof i === 'string' && i))]
  if (ids.length === 0) throw new Error('Choose at least one topic.')

  const docs = await (await col<PublicCategory>('categories'))
    .find({ id: { $in: ids } }, { projection: { _id: 0, nameKey: 0 } })
    .toArray()
  const found: PublicCategory[] = docs.map((d) => ({
    id: d.id,
    name: d.name,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }))
  const foundIds = new Set(found.map((c) => c.id))
  const categories = [...found].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name))
  const missingCategoryIds = ids.filter((i) => !foundIds.has(i))
  if (categories.length === 0) {
    throw new Error('The chosen topics no longer exist. Choose recipients again.')
  }

  const contacts = await (await col<Contact>('contacts'))
    .find(
      { categoryIds: { $in: categories.map((c) => c.id) } },
      { projection: { _id: 0, listId: 1, seq: 1, email: 1, valid: 1, values: 1 } },
    )
    .toArray()

  const listIds = [...new Set(contacts.map((c) => c.listId))]
  const lists = await (await col<ContactList>('lists'))
    .find({ id: { $in: listIds } }, { projection: { _id: 0 } })
    .toArray()
  const listById = new Map(lists.map((l) => [l.id, l]))

  // Stable order: oldest list first, then the order inside the list.
  const rank = new Map(
    [...lists].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((l, i) => [l.id, i]),
  )
  const usable = contacts
    .filter((c) => listById.has(c.listId))
    .sort((a, b) => rank.get(a.listId)! - rank.get(b.listId)! || a.seq - b.seq)

  // Column layout.
  const emailColumns = new Set(lists.map((l) => l.emailColumn))
  const otherHeaders: string[] = []
  for (const l of [...lists].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)) {
    for (const h of l.headers) if (h !== l.emailColumn && !otherHeaders.includes(h)) otherHeaders.push(h)
  }
  let emailColumn = emailColumns.size === 1 ? [...emailColumns][0] : 'Email'
  while (emailColumns.size !== 1 && otherHeaders.includes(emailColumn)) emailColumn += ' (merged)'
  const headers = [emailColumn, ...otherHeaders]

  const suppressed = await loadSuppressionSet()
  const stats: RecipientStats = { matched: usable.length, duplicates: 0, invalid: 0, suppressed: 0, recipients: 0 }
  const rowByEmail = new Map<string, Record<string, string>>()
  const seen = new Set<string>()
  const rows: Record<string, string>[] = []

  for (const c of usable) {
    const list = listById.get(c.listId)!
    if (!c.valid || !c.email) {
      stats.invalid += 1
      continue
    }
    if (seen.has(c.email)) {
      stats.duplicates += 1
      const kept = rowByEmail.get(c.email)
      if (kept) {
        for (const h of otherHeaders) {
          if (!kept[h] && c.values[h]) kept[h] = c.values[h]
        }
      }
      continue
    }
    seen.add(c.email)
    if (suppressed.has(c.email)) {
      stats.suppressed += 1
      continue
    }
    const row: Record<string, string> = { [emailColumn]: c.values[list.emailColumn] ?? c.email }
    for (const h of otherHeaders) row[h] = list.headers.includes(h) ? (c.values[h] ?? '') : ''
    rows.push(row)
    rowByEmail.set(c.email, row)
  }
  stats.recipients = rows.length

  if (rows.length > MAX_LIST_ROWS) {
    throw new Error(
      `These topics have ${rows.length.toLocaleString('en-IN')} recipients, above the ` +
        `${MAX_LIST_ROWS.toLocaleString('en-IN')} limit for one campaign. Choose fewer topics.`,
    )
  }

  const auto = autoMap(placeholders, headers)
  auto.emailColumn = emailColumn
  return { headers, emailColumn, rows, auto, stats, categories, missingCategoryIds }
}
