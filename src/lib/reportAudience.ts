import { col } from './db'

/**
 * Who a sent campaign went to, worked out from what the campaign saved when it was created:
 *   - a saved contact list (state.listId),
 *   - one or more topics (state.categoryIds),
 *   - otherwise a sheet that was uploaded for that one send.
 * A list that has been deleted since is reported as such, so its numbers are not lost or mixed up.
 * Nothing here is stored separately; it is read from the campaigns, lists and topics already in the database.
 */

export type AudienceKind = 'list' | 'topics' | 'upload' | 'removed-list'

export interface Audience {
  kind: AudienceKind
  listId?: string
  listName?: string
  /** Topic names, for kind 'topics'. */
  topics?: string[]
}

interface CampaignAudienceDoc {
  id: string
  state?: { listId?: unknown; categoryIds?: unknown }
}

export const NO_AUDIENCE: Audience = { kind: 'upload' }

export async function audiencesFor(campaignIds: string[]): Promise<Map<string, Audience>> {
  const out = new Map<string, Audience>()
  if (campaignIds.length === 0) return out

  const docs = await (await col<CampaignAudienceDoc>('campaigns'))
    .find({ id: { $in: campaignIds } }, { projection: { _id: 0, id: 1, 'state.listId': 1, 'state.categoryIds': 1 } })
    .toArray()

  const listIds = new Set<string>()
  const topicIds = new Set<string>()
  for (const d of docs) {
    const listId = typeof d.state?.listId === 'string' ? d.state.listId : ''
    if (listId) listIds.add(listId)
    else if (Array.isArray(d.state?.categoryIds)) for (const t of d.state.categoryIds) if (typeof t === 'string') topicIds.add(t)
  }

  const listNames = new Map<string, string>()
  if (listIds.size > 0) {
    const lists = await (await col<{ id: string; name: string }>('lists'))
      .find({ id: { $in: [...listIds] } }, { projection: { _id: 0, id: 1, name: 1 } })
      .toArray()
    for (const l of lists) listNames.set(l.id, l.name)
  }
  const topicNames = new Map<string, string>()
  if (topicIds.size > 0) {
    const topics = await (await col<{ id: string; name: string }>('categories'))
      .find({ id: { $in: [...topicIds] } }, { projection: { _id: 0, id: 1, name: 1 } })
      .toArray()
    for (const t of topics) topicNames.set(t.id, t.name)
  }

  for (const d of docs) {
    const listId = typeof d.state?.listId === 'string' ? d.state.listId : ''
    if (listId) {
      const name = listNames.get(listId)
      out.set(d.id, name ? { kind: 'list', listId, listName: name } : { kind: 'removed-list', listId })
      continue
    }
    const ids = Array.isArray(d.state?.categoryIds) ? d.state.categoryIds.filter((t): t is string => typeof t === 'string') : []
    if (ids.length > 0) {
      out.set(d.id, { kind: 'topics', topics: ids.map((t) => topicNames.get(t)).filter((n): n is string => Boolean(n)) })
      continue
    }
    out.set(d.id, NO_AUDIENCE)
  }
  return out
}
