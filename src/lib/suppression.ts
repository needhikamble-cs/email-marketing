import { col } from './db'

/**
 * The do-not-send list. Any address here is skipped on every campaign, and the
 * skip is recorded in the run log so there is evidence the request was honoured.
 *
 * Stored in the `suppression` collection (unique on email).
 */

export interface SuppressionEntry {
  email: string
  reason: string
  addedAt: string
}

const suppression = () => col<SuppressionEntry>('suppression')

export async function listSuppression(): Promise<SuppressionEntry[]> {
  const docs = await (await suppression()).find({}).sort({ _id: 1 }).toArray()
  return docs.map((d) => ({ email: d.email, reason: d.reason ?? '', addedAt: d.addedAt ?? '' }))
}

/** Lowercased address set, for O(1) checks during validation. */
export async function loadSuppressionSet(): Promise<Set<string>> {
  const docs = await (await suppression()).find({}, { projection: { email: 1 } }).toArray()
  return new Set(docs.map((d) => d.email))
}

/** Adds addresses, ignoring any already present. Returns how many were new. */
export async function addSuppression(emails: string[], reason: string): Promise<number> {
  const coll = await suppression()
  const addedAt = formatStamp(new Date())

  const unique = new Map<string, SuppressionEntry>()
  for (const raw of emails) {
    const email = raw.trim().toLowerCase()
    if (email && !unique.has(email)) unique.set(email, { email, reason: reason.trim(), addedAt })
  }

  let added = 0
  for (const entry of unique.values()) {
    // $setOnInsert keeps the original reason and date if the address is already listed.
    const res = await coll.updateOne({ email: entry.email }, { $setOnInsert: entry }, { upsert: true })
    if (res.upsertedCount > 0) added += 1
  }
  return added
}

export async function removeSuppression(email: string): Promise<boolean> {
  const key = email.trim().toLowerCase()
  const result = await (await suppression()).deleteOne({ email: key })
  if (result.deletedCount > 0) {
    // Back on the mailing list: clear the unsubscribed mark on this person's contacts.
    await (await col<{ email: string }>('contacts')).updateMany(
      { email: key },
      { $unset: { subscriptionStatus: '', unsubscribedAt: '' } },
    )
  }
  return result.deletedCount > 0
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** DD-Mon-YYYY, matching the format used everywhere else in the business. */
export function formatStamp(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${dd}-${MONTHS[date.getMonth()]}-${date.getFullYear()} ${hh}:${mm}`
}
