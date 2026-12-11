import crypto from 'node:crypto'

import { col, stripId } from './db'
import type { FormDraft, FormTemplate } from './forms'

const forms = () => col<FormTemplate>('form_templates')

export async function listForms(): Promise<FormTemplate[]> {
  const docs = await (await forms()).find({}).sort({ updatedAt: -1 }).toArray()
  return docs.map(stripId) as FormTemplate[]
}

export async function saveForm(draft: FormDraft): Promise<FormTemplate> {
  const now = new Date().toISOString()
  const doc: FormTemplate = { id: crypto.randomUUID(), ...draft, createdAt: now, updatedAt: now }
  await (await forms()).insertOne({ ...doc })
  return doc
}

export async function updateForm(id: string, draft: FormDraft): Promise<FormTemplate> {
  const coll = await forms()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That form no longer exists. It may have been deleted.')
  const doc: FormTemplate = { id, ...draft, createdAt: existing.createdAt, updatedAt: new Date().toISOString() }
  await coll.replaceOne({ id }, doc)
  return doc
}

export async function duplicateForm(id: string): Promise<FormTemplate> {
  const src = await (await forms()).findOne({ id })
  if (!src) throw new Error('That form no longer exists.')
  const { id: _i, createdAt: _c, updatedAt: _u, _id: _m, ...rest } = src as FormTemplate & { _id?: unknown }
  return saveForm({ ...rest, name: `${src.name} (copy)`.slice(0, 120), fields: src.fields.map((f) => ({ ...f, id: crypto.randomUUID().slice(0, 8) })) })
}

export async function deleteForm(id: string): Promise<boolean> {
  return ((await (await forms()).deleteOne({ id })).deletedCount ?? 0) > 0
}
