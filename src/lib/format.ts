/** Shared display formats: Indian digit grouping and DD-Mon-YYYY dates (IST). */

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const fmtNum = (n: number) => n.toLocaleString('en-IN')

/** 12.345 -> "12.3%". Pass null for "no data". */
export const fmtPct = (n: number | null | undefined, digits = 1) => (n == null || Number.isNaN(n) ? '—' : `${n.toFixed(digits)}%`)

/** "2026-12-07" (a local day key) -> "07-Dec-2026". */
export function fmtDayKey(key: string): string {
  const [y, m, d] = key.split('-')
  return `${d}-${MON[Number(m) - 1]}-${y}`
}

/** "2026-12-07" -> "07 Dec" (short axis label). */
export function fmtDayShort(key: string): string {
  const [, m, d] = key.split('-')
  return `${d} ${MON[Number(m) - 1]}`
}

/** An ISO date or Date -> "07-Dec-2026" in IST. */
export function fmtDate(v?: string | Date | null): string {
  if (!v) return '—'
  const d = typeof v === 'string' ? new Date(v) : v
  if (Number.isNaN(d.getTime())) return '—'
  const p = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).formatToParts(d)
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${g('day')}-${g('month')}-${g('year')}`
}

export function fmtDateTime(v?: string | Date | null): string {
  if (!v) return '—'
  const d = typeof v === 'string' ? new Date(v) : v
  if (Number.isNaN(d.getTime())) return '—'
  const t = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  return `${fmtDate(d)} ${t}`
}

/** "2 hours ago", "3 days ago", or the date once older than a week. */
export function timeAgo(v: string | Date, now = Date.now()): string {
  const t = (typeof v === 'string' ? new Date(v) : v).getTime()
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.round(h / 24)
  if (d <= 7) return `${d} day${d === 1 ? '' : 's'} ago`
  return fmtDate(new Date(t))
}

/** IST day key (YYYY-MM-DD) for a Date. */
export function istDayKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
