'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { C, GroupedBars, Legend } from '@/components/charts/Charts'
import { Modal } from '@/components/library/kit'
import { buttonClass } from '@/components/ui'
import { ZIcon } from '@/components/zc/icons'
import { fmtDate, fmtNum, fmtPct } from '@/lib/format'
import type { Audience } from '@/lib/reportAudience'
import type { Rates } from '@/lib/reportRates'
import type { CampaignStats } from '@/lib/reports'
import { csvPct, downloadCsv, toCsv } from '@/lib/reportsView'

/** Pieces the four Reports pages share, so they look and behave the same. */

export const RED = '#dc2626'

/** One sent campaign, as the Reports API returns it. */
export interface CampaignRow {
  id: string
  name: string
  subject: string
  status: string
  startedAt?: string
  updatedAt: string
  stats: CampaignStats
  rates: Rates
  trackingOn?: boolean
  clickableLinks?: number
  audience?: Audience
}
/** Open and click tracking was switched off, so Opened and Clicked have no data (not zero). */
export const noData = (c: { trackingOn?: boolean }, key: string) => c.trackingOn === false && (key === 'opened' || key === 'clicked')
export const sentAtOf = (c: { startedAt?: string; updatedAt: string }) => c.startedAt ?? c.updatedAt

export type ValueMode = 'pct' | 'num'

/** The metrics shown as tiles and compared side by side. */
export const METRICS = [
  { key: 'delivered', label: 'Delivered', color: C.green, count: (s: CampaignStats) => s.delivered, rate: (r: Rates) => r.delivery, good: 'high' },
  { key: 'opened', label: 'Opened', color: C.blue, count: (s: CampaignStats) => s.opened, rate: (r: Rates) => r.open, good: 'high' },
  { key: 'clicked', label: 'Clicked', color: C.violet, count: (s: CampaignStats) => s.clicked, rate: (r: Rates) => r.click, good: 'high' },
  { key: 'bounced', label: 'Bounced', color: C.amber, count: (s: CampaignStats) => s.bounced, rate: (r: Rates) => r.bounce, good: 'low' },
  { key: 'unsubscribed', label: 'Unsubscribed', color: RED, count: (s: CampaignStats) => s.unsubscribed, rate: (r: Rates) => r.unsubscribe, good: 'low' },
] as const

/** "% | 123" switch: show tiles as rates or as counts. */
export function ModeToggle({ value, onChange }: { value: ValueMode; onChange: (v: ValueMode) => void }) {
  const btn = (v: ValueMode, label: string, aria: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      aria-label={aria}
      title={aria}
      onClick={() => onChange(v)}
      className={`flex h-[35px] min-w-[38px] items-center justify-center px-2.5 text-[13px] font-bold transition-colors ${value === v ? 'bg-brand-700 text-white' : 'bg-white text-ink-500 hover:bg-ice-100'}`}
    >
      {label}
    </button>
  )
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-zc-line" role="group" aria-label="Show tiles as">
      {btn('pct', '%', 'Show percentages')}
      {btn('num', '123', 'Show counts')}
    </div>
  )
}

/** A number with its share underneath as a small bar. `unit` is what the bar is a share of. */
export function MetricTile({
  label,
  count,
  rate,
  mode,
  color,
  note,
  compact = false,
}: {
  label: string
  count: number
  rate: number | null
  mode: ValueMode
  color: string
  note?: string
  compact?: boolean
}) {
  const pct = rate == null ? 0 : Math.max(0, Math.min(100, rate * 100))
  const main = mode === 'pct' ? (rate == null ? '—' : fmtPct(rate * 100)) : fmtNum(count)
  return (
    <div
      className={`flex h-full min-w-0 flex-col justify-between rounded-xl border border-zc-hairline bg-white text-center ${compact ? 'px-1.5 py-1.5' : 'px-1 py-2.5 @[34rem]:px-1.5'}`}
      title={`${label}: ${fmtNum(count)} (${rate == null ? 'nothing sent' : fmtPct(rate * 100)} of messages sent)${note ? ` · ${note}` : ''}`}
    >
      <div className="tabular truncate text-[18px] leading-tight font-bold text-ink-900">{main}</div>
      <div className="truncate text-[12.5px] text-zc-muted">{label}</div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--color-ice-100)]" aria-hidden>
        <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}

/** Tile for a number that does not exist (tracking was off). Same size and shape as MetricTile so rows stay aligned. */
export function OffTile({ label }: { label: string }) {
  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-dashed border-zc-line bg-ice-50 px-1 py-2.5 @[34rem]:px-1.5 text-center" title="Open and click tracking was switched off for this campaign">
      <div className="text-[18px] leading-tight font-bold text-ink-400">Off</div>
      <div className="truncate text-[12.5px] text-zc-muted">{label}</div>
      <div className="mt-1.5 h-1" aria-hidden />
    </div>
  )
}

/**
 * The row of five metric tiles. The number of columns follows the width of the box the tiles sit in
 * (a container query), not the width of the screen, so a narrow card on a wide screen, a zoomed browser
 * and a phone all get tiles that are the same size and never overflow:
 * 5 across when each tile gets about 100px, otherwise 3 across, and 2 across on very small boxes (under 20rem).
 */
export function MetricGrid({ children }: { children: ReactNode }) {
  return (
    <div className="@container min-w-0">
      <div className="grid grid-cols-2 gap-2 @[20rem]:grid-cols-3 @[34rem]:grid-cols-5">{children}</div>
    </div>
  )
}

/** Big number card used for the totals strip. */
export function Kpi({ label, value, rate, tone, icon, note }: { label: string; value: number; rate?: number | null; tone: string; icon: string; note?: string }) {
  return (
    <div className="card flex items-center gap-2.5 p-3 sm:gap-3 sm:p-4" title={note}>
      <span className={`flex h-9 w-9 shrink-0 sm:h-11 sm:w-11 items-center justify-center rounded-xl ${tone}`}>
        <ZIcon d={icon} size={21} strokeWidth={1.7} />
      </span>
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-ink-500">{label}</p>
        <p className="tabular text-[22px] leading-tight font-extrabold tracking-tight text-ink-900">{fmtNum(value)}</p>
        {rate !== undefined && <p className="tabular text-xs font-semibold text-brand-600">{fmtPct(rate)}</p>}
      </div>
    </div>
  )
}

/** A checklist for the filter panel. */
export function ChoiceList({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { id: string; label: string; count?: number }[]
  value: string[]
  onChange: (v: string[]) => void
}) {
  return (
    <ul className="space-y-1.5" aria-label={label}>
      {options.map((o) => (
        <li key={o.id}>
          <label className="flex cursor-pointer items-center gap-2.5 text-[14px] text-zc-text">
            <input
              type="checkbox"
              className="zc-check"
              checked={value.includes(o.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))}
            />
            <span className="min-w-0 flex-1 truncate">{o.label}</span>
            {o.count !== undefined && <span className="tabular text-xs text-zc-muted">{fmtNum(o.count)}</span>}
          </label>
        </li>
      ))}
    </ul>
  )
}

/** Where the numbers come from, in one line, plus the warning when the bounce reader is off. */
export function HowToRead({ bounceConfigured }: { bounceConfigured: boolean }) {
  return (
    <p className="text-xs leading-relaxed text-zc-muted">
      Every percentage is out of the messages <strong>Sent</strong> (accepted by the recipient&rsquo;s mail server) and counts each person once.
      <strong> Delivered</strong> = accepted and not bounced{bounceConfigured ? '' : ' (the bounce reader is not set up, so later bounces are not collected and Bounced stays at zero)'}.
      Opened and Clicked leave out campaigns that had tracking switched off. Opened can run high or low because some mail apps block or auto-load images; clicks are more reliable.
    </p>
  )
}

const VERDICT = { high: 'highest', low: 'lowest' } as const

/** Side-by-side comparison of 2 to 6 campaigns: a chart, then every number in a table. */
export function CompareDialog({ rows, onClose }: { rows: CampaignRow[]; onClose: () => void }) {
  const names = rows.map((r) => r.name || 'Untitled')
  const pctOf = (r: number | null) => (r == null ? null : r * 100)

  function exportCompare() {
    const head = ['Metric', ...names.flatMap((n) => [`${n} (count)`, `${n} (%)`])]
    const lines = [
      ['Sent on', ...rows.flatMap((r) => [fmtDate(sentAtOf(r)), ''])],
      ['Sent', ...rows.flatMap((r) => [r.stats.sent, ''])],
      ...METRICS.map((m) => [m.label, ...rows.flatMap((r) => (noData(r, m.key) ? ['Tracking off', ''] : [m.count(r.stats), csvPct(m.rate(r.rates))]))]),
    ]
    downloadCsv('Envirocare_Campaign_Comparison.csv', toCsv(head, lines))
  }

  return (
    <Modal
      title={`Compare ${rows.length} campaigns`}
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button type="button" className={buttonClass('secondary')} onClick={exportCompare}>
            <ZIcon d="M12 4v12 M7 11l5 5 5-5 M5 20h14" size={16} /> Export comparison
          </button>
          <button type="button" className={buttonClass('primary')} onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <div className="mb-2">
            <Legend items={METRICS.filter((m) => m.key !== 'delivered').map((m) => ({ label: `${m.label === 'Opened' ? 'Open' : m.label === 'Clicked' ? 'Click' : m.label === 'Bounced' ? 'Bounce' : 'Unsubscribe'} rate`, color: m.color, shape: 'bar' as const }))} />
          </div>
          <GroupedBars
            categories={names}
            series={METRICS.filter((m) => m.key !== 'delivered').map((m) => ({
              key: m.key,
              label: `${m.label} rate`,
              color: m.color,
              values: rows.map((r) => (noData(r, m.key) ? null : pctOf(m.rate(r.rates)))),
            }))}
            format={(n) => `${n.toFixed(n % 1 === 0 ? 0 : 1)}%`}
            max={100}
          />
        </div>

        <div className="overflow-x-auto rounded-xl border border-zc-hairline">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zc-hairline bg-ice-50 text-left">
                <th className="px-3 py-2.5 text-xs font-semibold tracking-wide text-ink-400 uppercase">Metric</th>
                {rows.map((r) => (
                  <th key={r.id} className="min-w-[150px] px-3 py-2.5 text-right align-bottom">
                    <Link href={`/reports/${r.id}`} className="block max-w-[200px] truncate font-semibold text-brand-700 hover:underline" title={r.name}>
                      {r.name || 'Untitled'}
                    </Link>
                    <span className="block text-xs font-normal text-ink-400">{fmtDate(sentAtOf(r))}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-zc-hairline">
                <td className="px-3 py-2.5 font-semibold text-ink-700">Sent</td>
                {rows.map((r) => (
                  <td key={r.id} className="tabular px-3 py-2.5 text-right text-ink-900">{fmtNum(r.stats.sent)}</td>
                ))}
              </tr>
              {METRICS.map((m) => {
                const vals = rows.map((r) => (noData(r, m.key) ? null : m.rate(r.rates)))
                const real = vals.filter((v): v is number => v != null)
                const best = real.length > 1 ? (m.good === 'high' ? Math.max(...real) : Math.min(...real)) : null
                const allSame = real.length > 0 && real.every((v) => v === real[0])
                return (
                  <tr key={m.key} className="border-b border-zc-hairline last:border-0">
                    <td className="px-3 py-2.5 font-semibold text-ink-700">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: m.color }} aria-hidden />
                      {m.label}
                    </td>
                    {rows.map((r, i) => {
                      const v = vals[i]
                      const isBest = best !== null && v === best && !allSame
                      return (
                        <td key={r.id} className="tabular px-3 py-2.5 text-right">
                          {noData(r, m.key) ? (
                            <span className="text-ink-400" title="Open and click tracking was switched off for this campaign">Tracking off</span>
                          ) : (
                            <>
                              <span className="font-semibold text-ink-900">{fmtNum(m.count(r.stats))}</span>
                              <span className="ml-1.5 text-ink-500">{v == null ? '—' : fmtPct(v * 100)}</span>
                            </>
                          )}
                          {isBest && <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-bold text-brand-700">{VERDICT[m.good]}</span>}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zc-muted">Percentages are out of messages sent. The tag marks the {`highest delivery, open and click rate, and the lowest bounce and unsubscribe rate`}; it is left off when campaigns tie.</p>
      </div>
    </Modal>
  )
}

/** Wrapper for the empty states, so they read the same everywhere. */
export function EmptyNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center text-sm text-zc-muted">
      <p className="max-w-md">{children}</p>
      {action}
    </div>
  )
}
