import crypto from 'node:crypto'

import { compileBlocks, type Block, type TemplateSettings } from './blocks'
import { col, stripId } from './db'
import { extractPlaceholders } from './placeholders'
import { sanitiseFilename } from './paths'
import { resolveTemplateCategory } from './templateCategoriesDb'
import type { SavedTemplate } from './types'

/**
 * Templates live in the `templates` collection: name, subject, compiled HTML,
 * and (for templates built in the editor) the blocks, so they can be edited again.
 */

export interface TemplateDoc extends SavedTemplate {
  html: string
  blocks?: Block[]
  settings?: Partial<TemplateSettings>
}

export interface FullTemplate {
  entry: SavedTemplate
  html: string
  blocks: Block[] | null
  settings: Partial<TemplateSettings> | null
}

export interface TemplateInput {
  name: string
  subject?: string
  category?: string
  mode?: 'blocks' | 'html'
  html?: string
  blocks?: Block[]
  settings?: Partial<TemplateSettings>
}

const templates = () => col<TemplateDoc>('templates')

/** Fills fields that templates saved before step 4 do not have. */
function toEntry(doc: Partial<TemplateDoc>): SavedTemplate {
  const savedAt = doc.updatedAt ?? doc.savedAt ?? doc.createdAt ?? new Date(0).toISOString()
  return {
    id: doc.id!,
    name: doc.name ?? 'Untitled',
    subject: doc.subject ?? '',
    mode: doc.mode ?? 'html',
    filename: doc.filename ?? `${sanitiseFilename(doc.name ?? 'template', 'template')}.html`,
    category: doc.category,
    placeholders: doc.placeholders ?? [],
    sizeBytes: doc.sizeBytes ?? 0,
    createdAt: doc.createdAt ?? savedAt,
    updatedAt: savedAt,
    savedAt,
  }
}

/** Turns editor input into the stored fields. Blocks are compiled here, never trusted from the browser. */
function build(input: TemplateInput) {
  const name = input.name.trim()
  if (!name) throw new Error('Give the template a name.')
  const mode = input.mode === 'blocks' ? 'blocks' : 'html'
  const html = mode === 'blocks' ? compileBlocks(input.blocks ?? [], input.settings) : (input.html ?? '')
  if (!html.trim()) throw new Error('There is no HTML to save.')
  const subject = (input.subject ?? '').trim()
  return {
    name,
    subject,
    mode: mode as 'blocks' | 'html',
    category: undefined as string | undefined,
    html,
    blocks: mode === 'blocks' ? (input.blocks ?? []) : undefined,
    settings: mode === 'blocks' ? (input.settings ?? {}) : undefined,
    placeholders: extractPlaceholders(`${subject}\n${html}`),
    sizeBytes: Buffer.byteLength(html, 'utf8'),
    filename: `${sanitiseFilename(name, 'template')}.html`,
  }
}

export async function listTemplates(): Promise<SavedTemplate[]> {
  const docs = await (await templates()).find({}, { projection: { html: 0, blocks: 0, settings: 0 } }).toArray()
  return docs.map((d) => toEntry(stripId(d))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function saveTemplate(input: TemplateInput): Promise<SavedTemplate> {
  const now = new Date().toISOString()
  const fields = build(input)
  fields.category = await resolveTemplateCategory(input.category)
  const doc: TemplateDoc = {
    id: crypto.randomUUID(),
    ...fields,
    createdAt: now,
    updatedAt: now,
    savedAt: now,
  }
  await (await templates()).insertOne(doc)
  return toEntry(doc)
}

export async function updateTemplate(id: string, input: TemplateInput): Promise<SavedTemplate> {
  const coll = await templates()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('Template not found. It may have been deleted.')
  const now = new Date().toISOString()
  const fields = build(input)
  fields.category = await resolveTemplateCategory(input.category)
  // A save that does not mention the category (for example from a campaign) keeps the one it had.
  if (fields.category === undefined && existing.category) fields.category = existing.category
  // Replace, not $set, so switching blocks -> html drops the stale blocks.
  const doc: TemplateDoc = {
    id,
    ...fields,
    createdAt: existing.createdAt ?? existing.savedAt ?? now,
    updatedAt: now,
    savedAt: now,
  }
  await coll.replaceOne({ id }, doc)
  return toEntry(doc)
}

export async function duplicateTemplate(id: string): Promise<SavedTemplate> {
  const coll = await templates()
  const src = await coll.findOne({ id })
  if (!src) throw new Error('Template not found.')
  const now = new Date().toISOString()
  const { _id: _ignored, ...rest } = src
  const copy: TemplateDoc = {
    ...rest,
    id: crypto.randomUUID(),
    name: `${src.name} (copy)`,
    filename: `${sanitiseFilename(`${src.name} (copy)`, 'template')}.html`,
    mode: src.mode ?? 'html',
    subject: src.subject ?? '',
    createdAt: now,
    updatedAt: now,
    savedAt: now,
  }
  await coll.insertOne(copy)
  return toEntry(copy)
}

export async function loadTemplate(id: string): Promise<FullTemplate> {
  const doc = await (await templates()).findOne({ id })
  if (!doc) throw new Error('Saved template not found.')
  return {
    entry: toEntry(doc),
    html: doc.html,
    blocks: doc.blocks ?? null,
    settings: doc.settings ?? null,
  }
}

export async function deleteTemplate(id: string): Promise<boolean> {
  const result = await (await templates()).deleteOne({ id })
  return result.deletedCount > 0
}

/** Changes only the gallery category. Pass null to clear it. */
export async function setTemplateCategory(id: string, category: string | null): Promise<SavedTemplate> {
  if (category !== null && !(await resolveTemplateCategory(category))) throw new Error('Choose one of the listed categories.')
  const coll = await templates()
  const update = category === null ? { $unset: { category: '' as const } } : { $set: { category: (await resolveTemplateCategory(category)) as string } }
  const res = await coll.findOneAndUpdate({ id }, update, { returnDocument: 'after' })
  if (!res) throw new Error('Template not found. It may have been deleted.')
  return toEntry(stripId(res))
}

/** Just the HTML, for thumbnails. */
export async function templateHtml(id: string): Promise<string | null> {
  const doc = await (await templates()).findOne({ id }, { projection: { html: 1 } })
  return doc ? (doc.html ?? '') : null
}
