'use client'

import { useState } from 'react'

/*
 * Chart colours: two categorical slots from the validated default palette
 * (blue #257de0, orange #f47230; adjacent CVD separation passes). Orange is
 * under 3:1 contrast on white, so every series is also labelled directly,
 * differs in mark shape (bars vs line), and has a table view.
 */
const BLUE = '#0f9d58'
const ORANGE = '#2563eb'
const GRID = '#dfe3ec'
const INK = '#6b7280'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-07T14:00" -> "07 Dec 14:00";  "2026-12-07" -> "07 Dec" (DD-Mon). */
export function bucketLabel(t: string): string {
  const day = `${t.slice(8, 10)} ${MON[Number(t.slice(5, 7)) - 1]}`
  return t.length > 10 ? `${day} ${t.slice(11, 16)}` : day
}

export interface FunnelStep {
  label: string
  value: number
  note?: string
}

/** Horizontal bars, one series (blue), each a share of the first step. Values are written out. */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const base = Math.max(1, steps[0]?.value ?? 1)
  return (
    <div className="space-y-3" role="list" aria-label="Engagement funnel">
      {steps.map((s) => {
        const pct = (s.value / base) * 100
        return (
          <div key={s.label} role="listitem" className="grid grid-cols-[110px_1fr_120px] items-center gap-3 text-sm">
            <span className="font-semibold text-ink-900">{s.label}</span>
            <div className="h-3 bg-shell">
              {/* Anchored at the baseline (left), rounded at the data end. */}
              <div
                className="h-3"
                style={{ width: `${Math.min(100, pct)}%`, background: BLUE, borderRadius: '0 4px 4px 0' }}
              />
            </div>
            <span className="tabular text-right text-ink-700">
              {s.value.toLocaleString('en-IN')} <span className="text-ink-400">({pct.toFixed(1)}%)</span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

export interface Bucket {
  t: string
  opens: number
  clicks: number
}

const W = 720
const H = 260
const M = { l: 44, r: 16, t: 20, b: 36 }

function niceMax(n: number): number {
  if (n <= 4) return 4
  const pow = 10 ** Math.floor(Math.log10(n))
  const f = n / pow
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow
}

function topRounded(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

/**
 * Opens (bars) and clicks (line) over time on ONE axis (both are counts of events).
 * Hover any column for the exact numbers; "Show as table" gives the same data as text.
 */
export function TimelineChart({ buckets, unit }: { buckets: Bucket[]; unit: 'hour' | 'day' }) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)

  if (buckets.length === 0) {
    return <p className="text-sm text-ink-500">No opens or clicks recorded yet.</p>
  }

  const max = niceMax(Math.max(...buckets.map((b) => Math.max(b.opens, b.clicks))))
  const plotW = W - M.l - M.r
  const plotH = H - M.t - M.b
  const slot = plotW / buckets.length
  const barW = Math.max(2, Math.min(24, slot * 0.6))
  const x = (i: number) => M.l + slot * i + slot / 2
  const y = (v: number) => M.t + plotH - (v / max) * plotH
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f))
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 6))
  const line = buckets.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(b.clicks)}`).join('')
  const h = hover === null ? null : buckets[hover]

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-700">
        <span className="flex items-center gap-2">
          <span className="inline-block h-3 w-3" style={{ background: BLUE, borderRadius: '3px 3px 0 0' }} /> Opens
        </span>
        <span className="flex items-center gap-2">
          <svg width="20" height="10" aria-hidden>
            <line x1="0" y1="5" x2="20" y2="5" stroke={ORANGE} strokeWidth="2" />
            <circle cx="10" cy="5" r="4" fill={ORANGE} stroke="#fff" strokeWidth="2" />
          </svg>
          Clicks
        </span>
        <span className="text-ink-400">
          per {unit === 'hour' ? 'hour' : 'day'} (IST)
        </span>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Opens and clicks over time">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
              <text x={M.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={INK}>
                {t.toLocaleString('en-IN')}
              </text>
            </g>
          ))}

          {buckets.map((b, i) => (
            <path key={`o${b.t}`} d={topRounded(x(i) - barW / 2, y(b.opens), barW, M.t + plotH - y(b.opens), 4)} fill={BLUE} />
          ))}

          <path d={line} fill="none" stroke={ORANGE} strokeWidth="2" strokeLinejoin="round" />
          {buckets.map((b, i) => (
            <circle key={`c${b.t}`} cx={x(i)} cy={y(b.clicks)} r="4" fill={ORANGE} stroke="#fff" strokeWidth="2" />
          ))}

          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={M.t + plotH} stroke={INK} strokeWidth="1" strokeDasharray="3 3" />}

          {buckets.map((b, i) =>
            i % labelEvery === 0 ? (
              <text key={`l${b.t}`} x={x(i)} y={H - 12} textAnchor="middle" fontSize="11" fill={INK}>
                {bucketLabel(b.t)}
              </text>
            ) : null,
          )}

          {/* Wide invisible hit targets, bigger than the marks. */}
          {buckets.map((b, i) => (
            <rect
              key={`h${b.t}`}
              x={M.l + slot * i}
              y={M.t}
              width={slot}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
          ))}
        </svg>

        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-2 border border-hairline bg-white px-3 py-2 text-xs shadow"
            style={{ left: `${Math.min(75, Math.max(0, (x(hover) / W) * 100 - 8))}%` }}
          >
            <p className="font-semibold text-ink-900">{bucketLabel(h.t)}</p>
            <p className="text-ink-700">
              <span className="mr-1 inline-block h-2 w-2" style={{ background: BLUE }} />
              Opens: <strong>{h.opens}</strong>
            </p>
            <p className="text-ink-700">
              <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: ORANGE }} />
              Clicks: <strong>{h.clicks}</strong>
            </p>
          </div>
        )}
      </div>

      <button type="button" className="mt-2 text-sm font-semibold text-brand-700 hover:underline" onClick={() => setTable((v) => !v)}>
        {table ? 'Hide table' : 'Show as table'}
      </button>
      {table && (
        <div className="mt-2 max-h-64 overflow-auto border border-hairline">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-shell">
              <tr className="text-left">
                <th className="px-3 py-2 font-semibold">{unit === 'hour' ? 'Hour (IST)' : 'Day'}</th>
                <th className="px-3 py-2 text-right font-semibold">Opens</th>
                <th className="px-3 py-2 text-right font-semibold">Clicks</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.t} className="border-t border-hairline">
                  <td className="px-3 py-1.5">{bucketLabel(b.t)}</td>
                  <td className="tabular px-3 py-1.5 text-right">{b.opens}</td>
                  <td className="tabular px-3 py-1.5 text-right">{b.clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
