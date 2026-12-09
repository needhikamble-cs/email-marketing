import crypto from 'node:crypto'

import { DEFAULT_CATEGORY_NAMES, MAX_CATEGORY_DESCRIPTION, MAX_CATEGORY_NAME, UNCATEGORISED } from './categoryConstants'
import { col } from './db'

/**
 * Contact categories (Clients, Vendors, …). A category is a label kept in the
 * `categories` collection. The link to a contact is stored on the contact itself
 * as `categoryIds: string[]`, so one contact can carry several categories and
 * a contact with no such field (every contact saved before this feature) simply
 * has none.
 *
 * Deleting a category only removes the label from contacts. The contacts stay.
 */

export interface Category {
  id: string
  name: string
  /** Lowercased, single-spaced name. Unique index, so two users cannot create "vendors" and "Vendors". */
  nameKey: string
  /** Optional one-line explanation shown under the name on the Topics page. */
  description?: string
  createdAt: string
  updatedAt: string
}

export type PublicCategory = Omit<Category, 'nameKey'>

export interface CategorySummary extends PublicCategory {
  /** Contact records (across all lists) that carry this category. */
  contactCount: number
}

export { DEFAULT_CATEGORY_NAMES, MAX_CATEGORY_DESCRIPTION, MAX_CATEGORY_NAME, UNCATEGORISED }

const SEED_KEY = 'default-categories-seeded'

interface MetaDoc {
  key: string
  at: string
}

const categories = () => col<Category>('categories')
const contactsColl = () => col<{ id: string; listId: string; categoryIds?: string[] }>('contacts')

const toPublic = ({ nameKey: _k, ...rest }: Category): PublicCategory => rest
const keyOf = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name) throw new Error('Give the topic a name.')
  if (name.length > MAX_CATEGORY_NAME) {
    throw new Error(`Topic names can be at most ${MAX_CATEGORY_NAME} characters.`)
  }
  return name
}

function cleanDescription(raw: string | undefined): string {
  const text = (raw ?? '').trim().replace(/\s+/g, ' ')
  if (text.length > MAX_CATEGORY_DESCRIPTION) {
    throw new Error(`The description can be at most ${MAX_CATEGORY_DESCRIPTION} characters.`)
  }
  return text
}

/**
 * Creates the six starter categories once. A marker document records that this
 * has happened, so a category the user deletes later is never brought back.
 */
async function ensureDefaults(): Promise<void> {
  // One seeding at a time per process: parallel first requests wait for it instead of
  // returning a half-filled list. (The app runs as a single process; see DEPLOY.md.)
  const g = globalThis as unknown as { __envirocareCategorySeed?: Promise<void> }
  if (!g.__envirocareCategorySeed) {
    // Cleared when done, so later calls only do the quick "already seeded?" check.
    g.__envirocareCategorySeed = seedDefaults().finally(() => {
      g.__envirocareCategorySeed = undefined
    })
  }
  await g.__envirocareCategorySeed
}

async function seedDefaults(): Promise<void> {
  const meta = await col<MetaDoc>('meta')
  if (await meta.findOne({ key: SEED_KEY })) return

  const claim = await meta.updateOne(
    { key: SEED_KEY },
    { $setOnInsert: { key: SEED_KEY, at: new Date().toISOString() } },
    { upsert: true },
  )
  if (claim.upsertedCount === 0) return // another request is seeding / already did

  try {
    const coll = await categories()
    for (const name of DEFAULT_CATEGORY_NAMES) {
      const now = new Date().toISOString()
      try {
        await coll.insertOne({ id: crypto.randomUUID(), name, nameKey: keyOf(name), createdAt: now, updatedAt: now })
      } catch (err) {
        if (!isDuplicateKey(err)) throw err // the same name already exists: fine
      }
    }
  } catch (err) {
    await meta.deleteOne({ key: SEED_KEY }) // let the next request try again
    throw err
  }
}

export async function listCategories(): Promise<CategorySummary[]> {
  await ensureDefaults()
  const docs = await (await categories()).find({}, { projection: { _id: 0 } }).sort({ createdAt: 1, name: 1 }).toArray()
  const counts = await (await contactsColl())
    .aggregate<{ _id: string; n: number }>([
      { $match: { categoryIds: { $exists: true, $ne: [] } } },
      { $unwind: '$categoryIds' },
      { $group: { _id: '$categoryIds', n: { $sum: 1 } } },
    ])
    .toArray()
  const byId = new Map(counts.map((c) => [c._id, c.n]))
  return docs.map((d) => ({ ...toPublic(d), contactCount: byId.get(d.id) ?? 0 }))
}

export async function createCategory(rawName: string, rawDescription?: string): Promise<PublicCategory> {
  await ensureDefaults()
  const name = cleanName(rawName)
  const description = cleanDescription(rawDescription)
  const now = new Date().toISOString()
  const doc: Category = {
    id: crypto.randomUUID(),
    name,
    nameKey: keyOf(name),
    ...(description ? { description } : {}),
    createdAt: now,
    updatedAt: now,
  }
  try {
    await (await categories()).insertOne({ ...doc })
  } catch (err) {
    if (isDuplicateKey(err)) throw new Error(`A topic called "${name}" already exists.`)
    throw err
  }
  return toPublic(doc)
}

export async function renameCategory(id: string, rawName: string): Promise<PublicCategory> {
  return updateCategory(id, { name: rawName })
}

/** Changes the name and/or description. A description left out is kept; an empty one clears it. */
export async function updateCategory(
  id: string,
  change: { name?: string; description?: string },
): Promise<PublicCategory> {
  const set: Record<string, unknown> = { updatedAt: new Date().toISOString() }
  const unset: Record<string, ''> = {}
  let name = ''
  if (change.name !== undefined) {
    name = cleanName(change.name)
    set.name = name
    set.nameKey = keyOf(name)
  }
  if (change.description !== undefined) {
    const description = cleanDescription(change.description)
    if (description) set.description = description
    else unset.description = ''
  }
  try {
    const res = await (await categories()).findOneAndUpdate(
      { id },
      { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { returnDocument: 'after', projection: { _id: 0 } },
    )
    if (!res) throw new Error('Topic not found. It may have been deleted.')
    return toPublic(res)
  } catch (err) {
    if (isDuplicateKey(err)) throw new Error(`A topic called "${name}" already exists.`)
    throw err
  }
}

/** Deletes the category and strips it from every contact. Contacts themselves are kept. */
export async function deleteCategory(id: string): Promise<{ removedFromContacts: number } | null> {
  const res = await (await categories()).deleteOne({ id })
  if (res.deletedCount === 0) return null
  const pulled = await (await contactsColl()).updateMany({ categoryIds: id }, { $pull: { categoryIds: id } })
  return { removedFromContacts: pulled.modifiedCount }
}

/** Returns the ids de-duplicated, or throws if any of them is not a real category. */
export async function assertCategoriesExist(ids: string[] | undefined): Promise<string[]> {
  const unique = [...new Set((ids ?? []).filter((i) => typeof i === 'string' && i))]
  if (unique.length === 0) return []
  const found = await (await categories()).countDocuments({ id: { $in: unique } })
  if (found !== unique.length) {
    throw new Error('One of the chosen topics no longer exists. Reload the page and try again.')
  }
  return unique
}

/** Mongo filter for "contact carries any of these categories" (or none, via UNCATEGORISED). */
export function categoryFilter(ids: string[]): Record<string, unknown> | null {
  const wantNone = ids.includes(UNCATEGORISED)
  const real = ids.filter((i) => i && i !== UNCATEGORISED)
  const clauses: Record<string, unknown>[] = []
  if (real.length > 0) clauses.push({ categoryIds: { $in: real } })
  if (wantNone) clauses.push({ categoryIds: { $exists: false } }, { categoryIds: { $size: 0 } })
  if (clauses.length === 0) return null
  return clauses.length === 1 ? clauses[0] : { $or: clauses }
}

export interface BulkAssign {
  listId: string
  /** Omit to apply to every contact in the list. */
  contactIds?: string[]
  add?: string[]
  remove?: string[]
}

/** Adds and/or removes categories on many contacts of one list. Returns how many contacts matched. */
export async function bulkAssignCategories(input: BulkAssign): Promise<number> {
  const add = await assertCategoriesExist(input.add)
  const remove = [...new Set((input.remove ?? []).filter(Boolean))]
  if (add.length === 0 && remove.length === 0) throw new Error('Choose a topic to add or remove.')

  const coll = await contactsColl()
  const match: Record<string, unknown> = { listId: input.listId }
  if (input.contactIds) match.id = { $in: input.contactIds }

  const matched = await coll.countDocuments(match)
  // Two updates: Mongo does not allow $addToSet and $pull on the same field in one operation.
  if (add.length > 0) await coll.updateMany(match, { $addToSet: { categoryIds: { $each: add } } })
  if (remove.length > 0) await coll.updateMany(match, { $pull: { categoryIds: { $in: remove } } })
  await (await col<{ id: string; updatedAt: string }>('lists')).updateOne(
    { id: input.listId },
    { $set: { updatedAt: new Date().toISOString() } },
  )
  return matched
}
