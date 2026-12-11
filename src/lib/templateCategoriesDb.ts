import crypto from 'node:crypto'

import { col } from './db'
import { DEFAULT_TEMPLATE_CATEGORIES, MAX_CATEGORY_NAME, type TemplateCategoryInfo } from './templateCategories'

/** Managed template categories. Stored in `template_categories`; a template stores the category name. */
interface CategoryDoc {
  id: string
  name: string
  nameKey: string
  createdAt: string
}

const cats = () => col<CategoryDoc>('template_categories')
const keyOf = (n: string) => n.trim().toLowerCase()

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name) throw new Error('Give the category a name.')
  if (name.length > MAX_CATEGORY_NAME) throw new Error(`Keep the category name under ${MAX_CATEGORY_NAME} characters.`)
  if (keyOf(name) === 'uncategorised' || keyOf(name) === 'all') throw new Error(`"${name}" is reserved. Choose another name.`)
  return name
}

/** First use only: adds the four starting categories. Deleting them later does not bring them back. */
async function seedOnce() {
  const meta = await col<{ key: string; value?: unknown }>('meta')
  const done = await meta.findOne({ key: 'template_categories_seeded' })
  if (done) return
  const coll = await cats()
  const now = new Date().toISOString()
  for (const name of DEFAULT_TEMPLATE_CATEGORIES) {
    await coll.updateOne({ nameKey: keyOf(name) }, { $setOnInsert: { id: crypto.randomUUID(), name, nameKey: keyOf(name), createdAt: now } }, { upsert: true })
  }
  await meta.updateOne({ key: 'template_categories_seeded' }, { $set: { value: true } }, { upsert: true })
}

export async function listTemplateCategories(): Promise<TemplateCategoryInfo[]> {
  await seedOnce()
  const [docs, counts] = await Promise.all([
    (await cats()).find({}).sort({ createdAt: 1, name: 1 }).toArray(),
    (await col<{ category?: string }>('templates')).aggregate<{ _id: string; n: number }>([{ $match: { category: { $type: 'string' } } }, { $group: { _id: '$category', n: { $sum: 1 } } }]).toArray(),
  ])
  const byName = new Map(counts.map((c) => [c._id, c.n]))
  return docs.map((d) => ({ id: d.id, name: d.name, count: byName.get(d.name) ?? 0, createdAt: d.createdAt }))
}

/** The stored spelling of a category if it exists, otherwise undefined. */
export async function resolveTemplateCategory(name: string | null | undefined): Promise<string | undefined> {
  if (!name) return undefined
  await seedOnce()
  const doc = await (await cats()).findOne({ nameKey: keyOf(name) })
  return doc?.name
}

export async function createTemplateCategory(raw: string): Promise<TemplateCategoryInfo> {
  await seedOnce()
  const name = cleanName(raw)
  if (await (await cats()).findOne({ nameKey: keyOf(name) })) throw new Error(`A category called "${name}" already exists.`)
  const doc: CategoryDoc = { id: crypto.randomUUID(), name, nameKey: keyOf(name), createdAt: new Date().toISOString() }
  await (await cats()).insertOne(doc)
  return { id: doc.id, name, count: 0, createdAt: doc.createdAt }
}

/** Renaming moves every template that used the old name to the new one. */
export async function renameTemplateCategory(id: string, raw: string): Promise<{ moved: number }> {
  const name = cleanName(raw)
  const coll = await cats()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That category no longer exists.')
  const clash = await coll.findOne({ nameKey: keyOf(name), id: { $ne: id } })
  if (clash) throw new Error(`A category called "${name}" already exists.`)
  await coll.updateOne({ id }, { $set: { name, nameKey: keyOf(name) } })
  const res = await (await col<{ category?: string }>('templates')).updateMany({ category: existing.name }, { $set: { category: name } })
  return { moved: res.modifiedCount }
}

/** Templates are never deleted with their category: they become Uncategorised. */
export async function deleteTemplateCategory(id: string): Promise<{ moved: number }> {
  const coll = await cats()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That category no longer exists.')
  const res = await (await col<{ category?: string }>('templates')).updateMany({ category: existing.name }, { $unset: { category: '' } })
  await coll.deleteOne({ id })
  return { moved: res.modifiedCount }
}
