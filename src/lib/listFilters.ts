/**
 * Pure rules for the Manage Lists page: date ranges, search, sorting, tags, column matching.
 * No database and no sibling imports, so they are tested offline (scripts/lists-test.mjs).
 */

export const SORT_KEYS = [
  'created_desc',
  'created_asc',
  'name_asc',
  'name_desc',
  'contacts_desc',
  'contacts_asc',
  'updated_desc',
] as const
export type SortKey = (typeof SORT_KEYS)[number]

export const SORT_LABEL: Record<SortKey, string> = {
  created_desc: 'Recently Created',
  created_asc: 'Oldest Created',
  name_asc: 'List Name: A–Z',
  name_desc: 'List Name: Z–A',
  contacts_desc: 'Most Contacts',
  contacts_asc: 'Least Contacts',
  updated_desc: 'Recently Updated',
}

export const CREATED_PRESETS = ['today', '7d', '30d', '90d', 'custom'] as const
export type CreatedPreset = (typeof CREATED_PRESETS)[number]

export const parseSort = (v: unknown): SortKey =>
  (SORT_KEYS as readonly string[]).includes(v as string) ? (v as SortKey) : 'created_desc'

export const parsePreset = (v: unknown): CreatedPreset | '' =>
  (CREATED_PRESETS as readonly string[]).includes(v as string) ? (v as CreatedPreset) : ''

// --- Dates (India Standard Time, a fixed +05:30 offset with no daylight saving) --------------

const DAY = 86_400_000
const IST = 330 * 60_000

/** Midnight at the start of the IST day that contains `ms`. */
export function istDayStart(ms: number): number {
  return Math.floor((ms + IST) / DAY) * DAY - IST
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

function parseDateOnly(s: string): number | null {
  const m = DATE_ONLY.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const utc = Date.UTC(y, mo - 1, d)
  const back = new Date(utc)
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null
  return utc - IST // that calendar day starts at 00:00 IST
}

export interface DateRange {
  /** Inclusive, ISO string. */
  from?: string
  /** Inclusive, ISO string. */
  to?: string
}

/**
 * Today / Last 7 / 30 / 90 days include today. "Last 7 days" = today and the 6 days before it.
 * Custom: start and end are calendar dates (YYYY-MM-DD), both inclusive; either may be left out.
 */
export function createdRange(
  preset: CreatedPreset | '',
  from: string | undefined,
  to: string | undefined,
  now: Date = new Date(),
): DateRange | { error: string } {
  if (!preset) return {}
  const t = now.getTime()
  if (preset === 'custom') {
    const f = from ? parseDateOnly(from) : null
    const e = to ? parseDateOnly(to) : null
    if (from && f === null) return { error: 'The start date is not valid.' }
    if (to && e === null) return { error: 'The end date is not valid.' }
    if (f !== null && e !== null && f > e) return { error: 'The start date is after the end date.' }
    return {
      ...(f !== null ? { from: new Date(f).toISOString() } : {}),
      ...(e !== null ? { to: new Date(e + DAY - 1).toISOString() } : {}),
    }
  }
  const days = preset === 'today' ? 1 : preset === '7d' ? 7 : preset === '30d' ? 30 : 90
  return { from: new Date(istDayStart(t) - (days - 1) * DAY).toISOString(), to: new Date(t).toISOString() }
}

export function inRange(iso: string, range: DateRange): boolean {
  if (range.from && iso < range.from) return false
  if (range.to && iso > range.to) return false
  return true
}

/** "09-Dec-2026" and "10:30 AM", both in IST. The organisation writes dates as DD-Mon-YYYY. */
export function formatCreated(iso: string): { date: string; time: string } {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return {
    date: `${get('day')}-${get('month')}-${get('year')}`,
    time: `${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`,
  }
}

// --- Search, sort ---------------------------------------------------------------------------

export interface Searchable {
  name: string
  description?: string
  ownerName?: string
  tags?: string[]
}

export function matchesSearch(row: Searchable, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return [row.name, row.description ?? '', row.ownerName ?? '', ...(row.tags ?? [])]
    .join('\n')
    .toLowerCase()
    .includes(needle)
}

export interface Sortable {
  name: string
  contactCount: number
  createdAt: string
  updatedAt: string
}

export function sortRows<T extends Sortable>(rows: T[], sort: SortKey): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true })
  const out = [...rows]
  switch (sort) {
    case 'created_asc':
      return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || byName(a, b))
    case 'name_asc':
      return out.sort(byName)
    case 'name_desc':
      return out.sort((a, b) => byName(b, a))
    case 'contacts_desc':
      return out.sort((a, b) => b.contactCount - a.contactCount || byName(a, b))
    case 'contacts_asc':
      return out.sort((a, b) => a.contactCount - b.contactCount || byName(a, b))
    case 'updated_desc':
      return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b))
    default:
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b))
  }
}

// --- Tags, column names ---------------------------------------------------------------------

export const MAX_TAGS = 10
export const MAX_TAG_LENGTH = 30

/** Trim, drop blanks and case-insensitive repeats, keep the first spelling, cap the count. */
export function normaliseTags(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of input) {
    const tag = (typeof raw === 'string' ? raw : '').trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH)
    const key = tag.toLowerCase()
    if (!tag || seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= MAX_TAGS) break
  }
  return out
}

/** "Client Name", "client_name" and "CLIENT-NAME" are the same column. */
export const normaliseHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, '')

/**
 * Which of the target list's columns does each source column fill?
 * Returns target header -> source header (only for matches).
 */
export function matchColumns(targetHeaders: string[], sourceHeaders: string[]): Record<string, string> {
  const bySource = new Map<string, string>()
  for (const s of sourceHeaders) {
    const k = normaliseHeader(s)
    if (k && !bySource.has(k)) bySource.set(k, s)
  }
  const out: Record<string, string> = {}
  for (const t of targetHeaders) {
    const s = bySource.get(normaliseHeader(t))
    if (s !== undefined) out[t] = s
  }
  return out
}

/** Source headers the target list does not have yet (compared by normalised name). */
export function newColumns(targetHeaders: string[], sourceHeaders: string[]): string[] {
  const have = new Set(targetHeaders.map(normaliseHeader))
  const out: string[] = []
  for (const s of sourceHeaders) {
    const k = normaliseHeader(s)
    if (!k || have.has(k)) continue
    have.add(k)
    out.push(s)
  }
  return out
}

/** Who may change a list: an administrator, the owner, or anyone while the list has no owner. */
export function canEditList(list: { ownerId?: string }, actor: { id: string; role: 'admin' | 'user' }): boolean {
  return actor.role === 'admin' || !list.ownerId || list.ownerId === actor.id
}

/** The column names a brand-new empty list starts with. */
export const DEFAULT_HEADERS = ['Client name', 'Email']
export const DEFAULT_EMAIL_COLUMN = 'Email'

// --- Contact columns shown in the All contacts table ----------------------------------------

/**
 * The four columns the All contacts table shows besides the email address. Lists keep the original
 * sheet column names, so these are found by NAME, per list. A list with no such column simply has
 * none (the table shows "--").
 */
export interface ContactColumns {
  company?: string
  firstName?: string
  lastName?: string
  mobile?: string
}

const COMPANY_EXACT = ['companyname', 'company', 'organisationname', 'organizationname', 'organisation', 'organization', 'firmname', 'firm', 'businessname', 'business', 'employer', 'institutionname', 'institution', 'institute']
const FIRST_EXACT = ['firstname', 'fname', 'givenname', 'first', 'contactfirstname']
const LAST_EXACT = ['lastname', 'lname', 'surname', 'familyname', 'last', 'contactlastname']
/** Used for the First name column only when the sheet has no first-name column: one "Name" column holds the whole name. */
const FULL_NAME_EXACT = ['name', 'fullname', 'contactname', 'contactperson', 'personname', 'person', 'attendeename', 'visitorname', 'participantname', 'delegatename']
const MOBILE_EXACT = ['mobile', 'mobileno', 'mobilenumber', 'mobilephone', 'phone', 'phoneno', 'phonenumber', 'contactno', 'contactnumber', 'cell', 'cellphone', 'whatsapp', 'whatsappno', 'whatsappnumber', 'telephone', 'telephoneno', 'tel', 'phone1', 'mobile1']

export function guessContactColumns(headers: string[], emailColumn?: string): ContactColumns {
  const emailKey = emailColumn ? normaliseHeader(emailColumn) : ''
  const entries = headers
    .map((h) => ({ h, k: normaliseHeader(h) }))
    .filter((e) => e.k && e.k !== emailKey && !e.k.includes('email') && !e.k.includes('mail'))
  const taken = new Set<string>()
  const pick = (exact: string[], contains: string[] = []): string | undefined => {
    for (const want of exact) {
      const hit = entries.find((e) => e.k === want && !taken.has(e.h))
      if (hit) {
        taken.add(hit.h)
        return hit.h
      }
    }
    for (const part of contains) {
      const hit = entries.find((e) => e.k.includes(part) && !taken.has(e.h))
      if (hit) {
        taken.add(hit.h)
        return hit.h
      }
    }
    return undefined
  }
  const company = pick(COMPANY_EXACT, ['company', 'organisation', 'organization'])
  const firstName = pick(FIRST_EXACT, ['firstname']) ?? pick(FULL_NAME_EXACT)
  const lastName = pick(LAST_EXACT, ['lastname', 'surname'])
  const mobile = pick(MOBILE_EXACT, ['mobile', 'phone', 'whatsapp'])
  return { company, firstName, lastName, mobile }
}
