import type { DateRangeValue } from '@/components/ui'

import { istDayKey } from './format'
import type { CampaignStats } from './reports'

/**
 * Small pure helpers shared by the four Reports pages: which campaigns fall in a date range,
 * how to add up their numbers, and how to write a CSV. No data is made up here; every number
 * comes from the campaign stats the server computed from the `messages` collection.
 */

export interface Totals {
  campaigns: number
  sent: number
  /** Messages in campaigns that had open and click tracking on. Opened and Clicked rates are out of this, never out of Sent. */
  trackedSent: number
  delivered: number
  opened: number
  clicked: number
  bounced: number
  unsubscribed: number
  unopened: number
  failed: number
}

export const EMPTY_TOTALS: Totals = { campaigns: 0, sent: 0, trackedSent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0, unopened: 0, failed: 0 }

/**
 * Adds up campaign numbers. A campaign with tracking switched off has no open or click data at all, so
 * it adds to Sent, Delivered, Bounced and Unsubscribed but is left out of Opened, Clicked, Unopened and
 * the tracked total. Otherwise its zeros would pull every open rate down.
 */
export function sumStats(rows: { stats: CampaignStats; trackingOn?: boolean }[]): Totals {
  const t = { ...EMPTY_TOTALS, campaigns: rows.length }
  for (const { stats: s, trackingOn } of rows) {
    t.sent += s.sent
    t.delivered += s.delivered
    t.bounced += s.bounced
    t.unsubscribed += s.unsubscribed
    t.failed += s.failed
    if (trackingOn === false) continue
    t.trackedSent += s.sent
    t.opened += s.opened
    t.clicked += s.clicked
    t.unopened += s.unopened
  }
  return t
}

/** Rates (0 to 1) for a set of totals. Opened and Clicked use the tracked total; the rest use Sent. */
export function totalRates(t: Pick<Totals, 'sent' | 'trackedSent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'unsubscribed'>) {
  const r = (n: number, d: number) => (d > 0 ? n / d : null)
  return { delivery: r(t.delivered, t.sent), open: r(t.opened, t.trackedSent), click: r(t.clicked, t.trackedSent), bounce: r(t.bounced, t.sent), unsubscribe: r(t.unsubscribed, t.sent) }
}

/** A percentage out of messages sent (accepted), or null when nothing was sent. */
export const pctOfSent = (n: number, sent: number): number | null => (sent > 0 ? (n / sent) * 100 : null)

/** First and last day of a range as IST day keys. 'all' has no limits. */
export function dayBounds(v: DateRangeValue): { from?: string; to?: string } {
  if (v.preset === 'all') return {}
  if (v.preset === 'custom' && v.from && v.to) return { from: v.from, to: v.to }
  const n = Number(v.preset) || 30
  return { from: istDayKey(new Date(Date.now() - (n - 1) * 86_400_000)), to: istDayKey(new Date()) }
}

export function inDateRange(iso: string, v: DateRangeValue): boolean {
  const { from, to } = dayBounds(v)
  const day = istDayKey(new Date(iso))
  return (!from || day >= from) && (!to || day <= to)
}

export const csvCell = (v: string | number | null | undefined) => {
  const s = v == null ? '' : String(v)
  // A cell that starts with = + - @ can run as a formula when the file is opened in Excel. Prefix a quote.
  const safe = /^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** UTF-8 with a BOM, so Excel opens names with accents correctly. */
export function toCsv(head: string[], rows: (string | number | null | undefined)[][]): string {
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function downloadCsv(filename: string, csv: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

/** One-decimal percentage for a CSV cell: 0.665 -> "66.5"; null -> "". */
export const csvPct = (r: number | null | undefined) => (r == null ? '' : (r * 100).toFixed(1))
