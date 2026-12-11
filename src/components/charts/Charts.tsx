'use client'

import { useId, useRef, useState, type ReactNode } from 'react'

/*
 * Chart colours: slots 1-4 of the validated categorical palette (checked with the dataviz
 * validator: lightness, chroma, colour-blind separation and contrast all pass on white).
 * Identity is never colour alone: every chart has a legend, hover values and a table view.
 */
export const C = {
  green: '#0f9d58',
  blue: '#2563eb',
  amber: '#e07a1f',
  violet: '#7c4dbc',
  grid: '#e3ece8',
  axis: '#61736b',
  track: '#e8f0ed',
} as const

export interface Series {
  key: string
  label: string
  color: string
  /** One value per label. null = no data for that point (the line breaks). */
  values: (number | null)[]
}

const nice = (n: number): number => {
  if (n <= 0) return 1
  const pow = 10 ** Math.floor(Math.log10(n))
  const f = n / pow
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow
}

export function Legend({ items }: { items: { label: string; color: string; shape?: 'line' | 'bar' }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-700">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          {i.shape === 'bar' ? (
            <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: i.color }} />
          ) : (
            <svg width="22" height="10" aria-hidden>
              <line x1="0" y1="5" x2="22" y2="5" stroke={i.color} strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="11" cy="5" r="4" fill={i.color} stroke="#fff" strokeWidth="2" />
            </svg>
          )}
          {i.label}
        </li>
      ))}
    </ul>
  )
}

/** A tiny trend line for the KPI cards. Decorative: the number beside it is the data. */
export function Sparkline({ values, color, width = 92, height = 34 }: { values: number[]; color: string; width?: number; height?: number }) {
  const id = useId()
  if (values.length < 2) return <svg width={width} height={height} aria-hidden />
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 4) + 2, height - 4 - ((v - min) / span) * (height - 10)] as const)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${pts[pts.length - 1][0]},${height}L${pts[0][0]},${height}Z`} fill={`url(#${id})`} className="chart-fade" />
      <path d={line} pathLength={1} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="chart-draw" />
    </svg>
  )
}

/** A circular gauge: one value out of a whole, with the number written in the middle. */
export function Ring({
  value,
  color,
  size = 96,
  stroke = 10,
  label,
  center,
}: {
  /** 0-100 */
  value: number | null
  color: string
  size?: number
  stroke?: number
  label?: string
  center?: ReactNode
}) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label ?? `${pct.toFixed(1)} percent`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * circ} ${circ}`}
          className="ring-in"
          style={{ transition: 'stroke-dasharray 0.6s ease', ['--ring-c' as string]: circ }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center">{center}</div>
    </div>
  )
}

const W = 720
const H = 270
const M = { l: 46, r: 18, t: 18, b: 34 }

/**
 * Lines over a shared category axis (days or campaigns), one y-scale. Hover or touch anywhere to
 * read exact values. "Show as table" gives the same numbers as text.
 */
export function LineChart({
  labels,
  tooltipLabels,
  series,
  format = (n) => `${n}`,
  axisFormat,
  max,
  emptyText = 'No data in this period.',
  unitNote,
}: {
  labels: string[]
  tooltipLabels?: string[]
  series: Series[]
  format?: (n: number) => string
  axisFormat?: (n: number) => string
  /** Fixed top of the y-axis (e.g. 100 for percentages). Otherwise worked out from the data. */
  max?: number
  emptyText?: string
  unitNote?: string
}) {
  const id = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const [off, setOff] = useState<Set<string>>(new Set())

  const shown = series.filter((s) => !off.has(s.key))
  const all = shown.flatMap((s) => s.values.filter((v): v is number => v != null))
  if (labels.length === 0 || series.every((s) => s.values.every((v) => v == null))) {
    return <p className="py-10 text-center text-sm text-ink-500">{emptyText}</p>
  }

  const top = max ?? nice(Math.max(...(all.length ? all : [1]), 1) * 1.08)
  const plotW = W - M.l - M.r
  const plotH = H - M.t - M.b
  const n = labels.length
  const x = (i: number) => (n === 1 ? M.l + plotW / 2 : M.l + (plotW * i) / (n - 1))
  const y = (v: number) => M.t + plotH - (Math.min(v, top) / top) * plotH
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f)
  const every = Math.max(1, Math.ceil(n / 7))
  const af = axisFormat ?? format

  // Days with nothing to measure (no sends) are skipped, and the line joins the days that have data.
  const pathFor = (s: Series) => {
    let d = ''
    s.values.forEach((v, i) => {
      if (v == null) return
      d += `${d ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    })
    return d
  }
  const nonNull = (s: Series) => s.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0)
  const manyPoints = Math.max(...shown.map((s) => nonNull(s).length), 0) > 40

  function onMove(clientX: number) {
    const el = wrap.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * W
    const i = n === 1 ? 0 : Math.round(((px - M.l) / plotW) * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, i)))
  }

  const first = shown[0]
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show or hide lines">
          {series.map((s) => {
            const on = !off.has(s.key)
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setOff((p) => {
                    const next = new Set(p)
                    if (next.has(s.key)) next.delete(s.key)
                    else if (series.length - next.size > 1) next.add(s.key)
                    return next
                  })
                }
                className={`flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${
                  on ? 'border-hairline bg-white text-ink-900' : 'border-transparent bg-ice-100 text-ink-400'
                }`}
              >
                <svg width="20" height="10" aria-hidden>
                  <line x1="0" y1="5" x2="20" y2="5" stroke={on ? s.color : '#b7c5bf'} strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="10" cy="5" r="3.5" fill={on ? s.color : '#b7c5bf'} stroke="#fff" strokeWidth="1.5" />
                </svg>
                {s.label}
              </button>
            )
          })}
        </div>
        {unitNote && <span className="text-xs text-ink-400">{unitNote}</span>}
      </div>

      <div
        ref={wrap}
        className="relative touch-pan-y"
        onMouseMove={(e) => onMove(e.clientX)}
        onMouseLeave={() => setHover(null)}
        onTouchMove={(e) => onMove(e.touches[0].clientX)}
        onTouchEnd={() => setHover(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${series.map((s) => s.label).join(' and ')} over time`}>
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={first?.color ?? C.green} stopOpacity="0.18" />
              <stop offset="1" stopColor={first?.color ?? C.green} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke={C.grid} strokeWidth="1" />
              <text x={M.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.axis}>
                {af(t)}
              </text>
            </g>
          ))}
          {first && nonNull(first).length > 1 && (
            <path d={`${pathFor(first)}L${x(nonNull(first).at(-1)!)},${y(0)}L${x(nonNull(first)[0])},${y(0)}Z`} fill={`url(#${id}-fill)`} className="chart-fade" />
          )}
          {shown.map((s) => (
            <path key={s.key} d={pathFor(s)} pathLength={1} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" className="chart-draw" />
          ))}
          {shown.map((s) =>
            s.values.map((v, i) =>
              v == null || (manyPoints && hover !== i) ? null : <circle key={`${s.key}${i}`} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 3.6} fill={s.color} stroke="#fff" strokeWidth="2" className="chart-fade" style={{ animationDelay: '0.9s' }} />,
            ),
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={M.t + plotH} stroke={C.axis} strokeWidth="1" strokeDasharray="3 3" />}
          {labels.map((l, i) =>
            i % every === 0 || i === n - 1 ? (
              <text key={`${l}${i}`} x={x(i)} y={H - 10} textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'} fontSize="11" fill={C.axis}>
                {l.length > 14 ? `${l.slice(0, 13)}…` : l}
              </text>
            ) : null,
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-xl border border-hairline bg-white px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
            style={{ left: `${Math.min(68, Math.max(0, (x(hover) / W) * 100 - 10))}%` }}
          >
            <p className="mb-1 font-semibold text-ink-900">{tooltipLabels?.[hover] ?? labels[hover]}</p>
            {shown.map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-4 text-ink-700">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  {s.label}
                </span>
                <strong className="tabular">{s.values[hover] == null ? '—' : format(s.values[hover]!)}</strong>
              </p>
            ))}
          </div>
        )}
      </div>

      <button type="button" className="mt-1 text-[13px] font-semibold text-brand-700 hover:underline" onClick={() => setTable((v) => !v)}>
        {table ? 'Hide table' : 'Show as table'}
      </button>
      {table && (
        <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-hairline">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-ice-50">
              <tr className="text-left">
                <th className="px-3 py-2 font-semibold">Date / campaign</th>
                {series.map((s) => (
                  <th key={s.key} className="px-3 py-2 text-right font-semibold">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={`${l}${i}`} className="border-t border-hairline">
                  <td className="px-3 py-1.5">{tooltipLabels?.[i] ?? l}</td>
                  {series.map((s) => (
                    <td key={s.key} className="tabular px-3 py-1.5 text-right">
                      {s.values[i] == null ? '—' : format(s.values[i]!)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * Grouped vertical bars: one group per category (a campaign), one bar per series (a rate).
 * Bars start at the baseline and are rounded at the top. Hover for exact values.
 */
export function GroupedBars({
  categories,
  series,
  format = (n) => `${n}`,
  max,
}: {
  categories: string[]
  series: Series[]
  format?: (n: number) => string
  max?: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null))
  const top = max ?? nice(Math.max(...all, 1) * 1.1)
  const w = 1100
  const h = 300
  const m = { l: 46, r: 12, t: 16, b: 44 }
  const plotW = w - m.l - m.r
  const plotH = h - m.t - m.b
  const slot = plotW / Math.max(1, categories.length)
  const groupW = Math.min(slot * 0.78, 28 * series.length + 8)
  const barW = Math.max(4, (groupW - (series.length - 1) * 3) / series.length)
  const y = (v: number) => m.t + plotH - (Math.min(v, top) / top) * plotH
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f)

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Campaign comparison">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} stroke={C.grid} />
            <text x={m.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={C.axis}>
              {format(t)}
            </text>
          </g>
        ))}
        {categories.map((c, ci) => {
          const gx = m.l + slot * ci + (slot - groupW) / 2
          return (
            <g key={c + ci} onMouseEnter={() => setHover(ci)} onMouseLeave={() => setHover(null)}>
              <rect x={m.l + slot * ci} y={m.t} width={slot} height={plotH} fill={hover === ci ? '#f1f7f4' : 'transparent'} />
              {series.map((s, si) => {
                const v = s.values[ci]
                if (v == null) return null
                const bx = gx + si * (barW + 3)
                const by = y(v)
                const bh = Math.max(1.5, m.t + plotH - by)
                const r = Math.min(4, barW / 2, bh)
                return (
                  <path
                    key={s.key}
                    d={`M${bx},${by + bh}V${by + r}Q${bx},${by} ${bx + r},${by}H${bx + barW - r}Q${bx + barW},${by} ${bx + barW},${by + r}V${by + bh}Z`}
                    fill={s.color}
                    className="chart-grow-y"
                    style={{ animationDelay: `${Math.min(ci * 40, 500)}ms` }}
                  />
                )
              })}
              <text x={m.l + slot * ci + slot / 2} y={h - 22} textAnchor="middle" fontSize="11" fill={C.axis}>
                {c.length > 16 ? `${c.slice(0, 15)}…` : c}
              </text>
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-40 rounded-xl border border-hairline bg-white px-3 py-2 text-xs shadow-[var(--shadow-pop)]"
          style={{ left: `${Math.min(62, Math.max(0, ((m.l + slot * (hover + 0.5)) / w) * 100 - 8))}%` }}
        >
          <p className="mb-1 font-semibold text-ink-900">{categories[hover]}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center justify-between gap-4 text-ink-700">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-[2px]" style={{ background: s.color }} />
                {s.label}
              </span>
              <strong className="tabular">{s.values[hover] == null ? '—' : format(s.values[hover]!)}</strong>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

/** Small vertical bars for counts per day (e.g. new contacts). Baseline-anchored, hover for the exact number. */
export function MiniBars({ labels, values, color = C.green, height = 64 }: { labels: string[]; values: number[]; color?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...values)
  const n = values.length
  const bw = 100 / Math.max(1, n)
  return (
    <div className="relative">
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img" aria-label="Counts per day">
        {values.map((v, i) => {
          const bh = v === 0 ? 1 : Math.max(3, (v / max) * (height - 4))
          return (
            <g key={labels[i] + i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={i * bw} y={0} width={bw} height={height} fill="transparent" />
              <rect x={i * bw + bw * 0.18} y={height - bh} width={bw * 0.64} height={bh} rx="0.8" fill={color} opacity={hover === null || hover === i ? 1 : 0.5} className="chart-grow-y" style={{ animationDelay: `${Math.min(i * 15, 500)}ms` }} />
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute -top-9 z-10 -translate-x-1/2 rounded-lg border border-hairline bg-white px-2 py-1 text-[11px] whitespace-nowrap shadow-[var(--shadow-pop)]" style={{ left: `${(hover + 0.5) * bw}%` }}>
          {labels[hover]}: <strong>{values[hover]}</strong>
        </div>
      )}
    </div>
  )
}

/** Horizontal bars with the value written at the end. One colour; each bar is a share of `total`. */
export function HBars({
  items,
  total,
}: {
  items: { label: string; value: number; color?: string; note?: string }[]
  total?: number
}) {
  const base = Math.max(1, total ?? Math.max(...items.map((i) => i.value), 1))
  return (
    <ul className="space-y-3">
      {items.map((it, idx) => {
        const pct = (it.value / base) * 100
        return (
          <li key={it.label} className="grid grid-cols-[76px_minmax(40px,1fr)_auto] items-center gap-3 text-sm">
            <span className="font-semibold text-ink-900">{it.label}</span>
            <div className="h-3 rounded-r-full bg-[var(--color-ice-100)]">
              <div className="chart-grow-x h-3 rounded-r-full" style={{ width: `${Math.min(100, pct)}%`, background: it.color ?? C.green, animationDelay: `${idx * 90}ms` }} />
            </div>
            <span className="tabular text-right text-ink-700">
              {it.value.toLocaleString('en-IN')} <span className="text-ink-400">({pct.toFixed(1)}%)</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
