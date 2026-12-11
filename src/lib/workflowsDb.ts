import crypto from 'node:crypto'

import { col, stripId } from './db'
import type { WorkflowDraft, WorkflowTemplate } from './workflows'

const flows = () => col<WorkflowTemplate>('workflow_templates')

export async function listWorkflows(): Promise<WorkflowTemplate[]> {
  const docs = await (await flows()).find({}).sort({ updatedAt: -1 }).toArray()
  return docs.map(stripId) as WorkflowTemplate[]
}

export async function getWorkflow(id: string): Promise<WorkflowTemplate | null> {
  const doc = await (await flows()).findOne({ id })
  return doc ? (stripId(doc) as WorkflowTemplate) : null
}

export async function saveWorkflow(draft: WorkflowDraft): Promise<WorkflowTemplate> {
  const now = new Date().toISOString()
  const doc: WorkflowTemplate = { id: crypto.randomUUID(), ...draft, createdAt: now, updatedAt: now }
  await (await flows()).insertOne({ ...doc })
  return doc
}

export async function updateWorkflow(id: string, draft: WorkflowDraft): Promise<WorkflowTemplate> {
  const coll = await flows()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That workflow no longer exists. It may have been deleted.')
  const doc: WorkflowTemplate = { id, ...draft, createdAt: existing.createdAt, updatedAt: new Date().toISOString() }
  await coll.replaceOne({ id }, doc)
  return doc
}

export async function duplicateWorkflow(id: string): Promise<WorkflowTemplate> {
  const src = await getWorkflow(id)
  if (!src) throw new Error('That workflow no longer exists.')
  return saveWorkflow({
    name: `${src.name} (copy)`.slice(0, 120),
    description: src.description,
    trigger: src.trigger,
    steps: src.steps.map((s) => ({ ...s, id: crypto.randomUUID().slice(0, 8) })),
  })
}

export async function deleteWorkflow(id: string): Promise<boolean> {
  return ((await (await flows()).deleteOne({ id })).deletedCount ?? 0) > 0
}
