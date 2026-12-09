import crypto from 'node:crypto'
import { ObjectId } from 'mongodb'

import { attachmentBucket, col } from './db'
import { clickableLinkCount } from './preflight'
import type { RunProgress } from './types'

/**
 * Campaigns: the saved draft of the wizard plus what happened when it was sent.
 *
 * `state` is the wizard's whole state WITHOUT the recipient rows. Rows go in
 * `campaign_rows` (one document per campaign, only for uploaded sheets) because
 * a MongoDB document is capped at 16 MB. A campaign that uses a saved contact
 * list, or recipient categories, stores no rows at all; they are reloaded when
 * it is opened.
 */

export type CampaignStatus = 'draft' | 'sending' | 'sent' | 'stopped' | 'failed' | 'interrupted'

export interface CampaignCounts {
  total: number
  sent: number
  failed: number
  skipped: number
}

export interface Campaign {
  id: string
  name: string
  status: CampaignStatus
  /** Wizard step the user was on: 0 Setup, 1 Template, 2 Recipients, 3 Review, 4 Send. */
  step: number
  subject: string
  recipientCount: number
  state: Record<string, unknown>
  runId?: string
  counts?: CampaignCounts
  createdAt: string
  updatedAt: string
  startedAt?: string
  finishedAt?: string
}

export type CampaignSummary = Omit<Campaign, 'state'>

interface RowsDoc {
  campaignId: string
  rows: Record<string, string>[]
}

export interface DraftInput {
  name: string
  step: number
  state: Record<string, unknown>
  /** Present only when the uploaded rows changed since the last save. */
  rows?: Record<string, string>[]
  recipientCount: number
}

/** Stay clear of Mongo's 16 MB document limit. */
const MAX_DOC_BYTES = 12 * 1024 * 1024

const campaigns = () => col<Campaign>('campaigns')
const rowsColl = () => col<RowsDoc>('campaign_rows')

const clean = <T extends { _id?: unknown }>(doc: T) => {
  const { _id: _ignored, ...rest } = doc
  return rest
}

function assertSize(value: unknown, what: string) {
  if (JSON.stringify(value).length > MAX_DOC_BYTES) {
    throw new Error(
      `This campaign's ${what} is too large to save as a draft. ` +
        (what === 'recipient list'
          ? 'Save the recipients as a contact list on the Contacts page and pick that list instead.'
          : 'Reduce the HTML size.'),
    )
  }
}

/**
 * A campaign marked "sending" whose run is no longer in this server's memory
 * was cut short (restart, crash). Mark it so it does not look live forever.
 */
async function reconcile(c: Campaign): Promise<Campaign> {
  // Loaded on demand: runner.ts imports this file, so a top-level import would be circular.
  const { getRun } = await import('./runner')
  if (c.status === 'sending' && (!c.runId || !getRun(c.runId))) {
    const next = { status: 'interrupted' as const, finishedAt: new Date().toISOString() }
    await (await campaigns()).updateOne({ id: c.id }, { $set: next })
    return { ...c, ...next }
  }
  return c
}

export async function listCampaigns(): Promise<CampaignSummary[]> {
  const docs = await (await campaigns()).find({}, { projection: { _id: 0, state: 0 } }).toArray()
  const full = await Promise.all(docs.map((d) => reconcile({ ...d, state: {} })))
  return full
    .map(({ state: _state, ...rest }) => rest)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

/** For the reports: was open/click tracking on, and does the email have any web link to click? */
export async function trackingInfo(ids: string[]): Promise<Map<string, { trackingOn: boolean; clickableLinks: number }>> {
  const docs = await (await campaigns())
    .find({ id: { $in: ids } }, { projection: { _id: 0, id: 1, 'state.trackEngagement': 1, 'state.html': 1 } })
    .toArray()
  return new Map(
    docs.map((d) => {
      const st = (d.state ?? {}) as { trackEngagement?: boolean; html?: string }
      return [d.id, { trackingOn: st.trackEngagement !== false, clickableLinks: clickableLinkCount(String(st.html ?? '')) }]
    }),
  )
}

export async function getCampaign(id: string) {
  const doc = await (await campaigns()).findOne({ id })
  if (!doc) throw new Error('Campaign not found. It may have been deleted.')
  const campaign = await reconcile(clean(doc))
  const rowsDoc = await (await rowsColl()).findOne({ campaignId: id })
  return { campaign, rows: rowsDoc?.rows ?? null }
}

/** Creates the draft when `id` is null, otherwise updates it. Only drafts can be edited. */
export async function saveDraft(id: string | null, input: DraftInput): Promise<CampaignSummary> {
  assertSize(input.state, 'content')
  if (input.rows) assertSize(input.rows, 'recipient list')

  const coll = await campaigns()
  const now = new Date().toISOString()
  const subject = typeof input.state.subject === 'string' ? input.state.subject : ''
  // Recipients that are looked up fresh each time (saved list, or categories) are not stored with the draft.
  const usesList =
    (typeof input.state.listId === 'string' && input.state.listId !== '') ||
    (Array.isArray(input.state.categoryIds) && input.state.categoryIds.length > 0)

  if (!id) {
    const doc: Campaign = {
      id: crypto.randomUUID(),
      name: input.name,
      status: 'draft',
      step: input.step,
      subject,
      recipientCount: input.recipientCount,
      state: input.state,
      createdAt: now,
      updatedAt: now,
    }
    await coll.insertOne(doc)
    id = doc.id
  } else {
    const existing = await coll.findOne({ id })
    if (!existing) throw new Error('Campaign not found. It may have been deleted.')
    if (existing.status !== 'draft') {
      throw new Error('This campaign has already been sent and can no longer be edited.')
    }
    await coll.updateOne(
      { id },
      {
        $set: {
          name: input.name,
          step: input.step,
          subject,
          recipientCount: input.recipientCount,
          state: input.state,
          updatedAt: now,
        },
      },
    )
  }

  const rows = await rowsColl()
  if (usesList) await rows.deleteOne({ campaignId: id })
  else if (input.rows) {
    await rows.replaceOne({ campaignId: id }, { campaignId: id, rows: input.rows }, { upsert: true })
  }

  const { state: _state, ...summary } = clean((await coll.findOne({ id }))!)
  return summary
}

export async function markCampaignStarted(id: string, runId: string, total: number) {
  const now = new Date().toISOString()
  await (await campaigns()).updateOne(
    { id, status: 'draft' },
    {
      $set: {
        status: 'sending',
        runId,
        startedAt: now,
        updatedAt: now,
        counts: { total, sent: 0, failed: 0, skipped: 0 },
      },
    },
  )
}

export async function markCampaignFinished(id: string, p: RunProgress) {
  const status: CampaignStatus =
    p.status === 'completed' ? 'sent' : p.status === 'stopped' ? 'stopped' : 'failed'
  const now = new Date().toISOString()
  await (await campaigns()).updateOne(
    { id },
    {
      $set: {
        status,
        finishedAt: now,
        updatedAt: now,
        counts: { total: p.total, sent: p.sent, failed: p.failed, skipped: p.skipped },
      },
    },
  )
}

export async function deleteCampaign(id: string): Promise<boolean> {
  const coll = await campaigns()
  const doc = await coll.findOne({ id })
  if (!doc) return false
  if (doc.status === 'sending') throw new Error('This campaign is sending right now. Stop it first.')

  // Drafts own their uploaded attachments. Sent campaigns keep theirs for the record.
  if (doc.status === 'draft') {
    const atts = (doc.state.attachments as { storedAs?: string }[] | undefined) ?? []
    const bucket = await attachmentBucket()
    for (const a of atts) {
      if (a.storedAs && ObjectId.isValid(a.storedAs)) {
        await bucket.delete(new ObjectId(a.storedAs)).catch(() => {})
      }
    }
  }
  await coll.deleteOne({ id })
  await (await rowsColl()).deleteOne({ campaignId: id })
  return true
}

/** Copies a campaign into a fresh draft (same content and recipients, no attachments). */
export async function duplicateCampaign(id: string): Promise<CampaignSummary> {
  const { campaign, rows } = await getCampaign(id)
  const state = { ...campaign.state, attachments: [], campaignName: `${campaign.name} (copy)` }
  return saveDraft(null, {
    name: `${campaign.name} (copy)`,
    step: 0,
    state,
    rows: rows ?? undefined,
    recipientCount: campaign.recipientCount,
  })
}
