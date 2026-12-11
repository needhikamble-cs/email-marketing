'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtDayKey } from '@/lib/format'

/** Shared primitives. Every page uses these, so the whole app keeps one look. */

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-1 sm:px-6">
          <div className="min-w-0">
            {title && <h2 className="text-[16px] font-bold tracking-tight text-ink-900">{title}</h2>}
            {subtitle && <p className="mt-1 text-[13px] text-ink-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`px-5 py-4 sm:px-6 sm:py-5 ${bodyClassName}`}>{children}</div>
    </section>
  )
}

/** Page title block: big heading, one line of help, and actions on the right. */
export function PageTitle({ title, subtitle, actions, icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 items-center gap-3">
        {icon}
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-extrabold tracking-tight text-ink-900">{title}</h1>
          {subtitle && <p className="mt-1 max-w-2xl text-[14px] text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-r from-brand-600 to-teal-600 text-white shadow-sm hover:from-brand-700 hover:to-teal-600 hover:shadow-[0_8px_18px_-8px_rgba(18,135,90,0.65)] disabled:opacity-45',
  secondary: 'border border-brand-600/50 text-brand-700 bg-white hover:bg-brand-50 disabled:opacity-40',
  ghost: 'text-ink-500 hover:bg-ice-100 hover:text-ink-900 disabled:opacity-40',
  danger: 'bg-red-700 text-white hover:bg-red-800 disabled:bg-red-700/40',
  success: 'bg-leaf-600 text-white hover:bg-leaf-700 disabled:bg-leaf-600/40',
}

export const buttonClass = (variant: ButtonVariant = 'primary', extra = '') =>
  `inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all duration-200 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:hover:translate-y-0 ${BUTTON_STYLES[variant]} ${extra}`

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button {...props} className={buttonClass(variant, className)} />
}

export function Field({
  label,
  hint,
  error,
  children,
  className = '',
}: {
  label: string
  hint?: ReactNode
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-medium text-red-700">{error}</span>}
    </label>
  )
}

export const inputClass =
  'w-full rounded-xl border border-hairline bg-white px-3.5 py-2 text-sm text-ink-900 transition-[border-color,box-shadow] duration-200 placeholder:text-ink-400 hover:border-zc-line focus:border-brand-600 focus:shadow-[0_0_0_3px_rgba(18,135,90,0.14)]'

export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'error' | 'success'
  title?: ReactNode
  children?: ReactNode
}) {
  const tones = {
    info: 'border-teal-500/25 bg-ice-50 text-ink-900',
    warn: 'border-amber-300 bg-amber-50 text-amber-900',
    error: 'border-red-300 bg-red-50 text-red-900',
    success: 'border-leaf-500/40 bg-leaf-100 text-leaf-700',
  }
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="card px-4 py-3">
      <div className={`tabular text-2xl font-extrabold tracking-tight ${tone ?? 'text-brand-700'}`}>{value}</div>
      <div className="mt-0.5 text-xs tracking-wide text-ink-400 uppercase">{label}</div>
    </div>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  )
}

type PillTone = 'green' | 'blue' | 'amber' | 'red' | 'grey' | 'violet'
const PILL: Record<PillTone, string> = {
  green: 'bg-leaf-100 text-leaf-700',
  blue: 'bg-ice-200 text-teal-600',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
  grey: 'bg-hairline text-ink-700',
  violet: 'bg-violet-100 text-violet-800',
}
export function Pill({ tone = 'grey', children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[tone]}`}>{children}</span>
}

/** Campaign status -> pill. Used by the dashboard, the campaigns list and reports. */
export const CAMPAIGN_STATUS: Record<string, { label: string; tone: PillTone }> = {
  draft: { label: 'Draft', tone: 'amber' },
  sending: { label: 'Sending', tone: 'blue' },
  sent: { label: 'Sent', tone: 'green' },
  stopped: { label: 'Stopped', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
  interrupted: { label: 'Interrupted', tone: 'red' },
}
export function StatusPill({ status }: { status: string }) {
  const s = CAMPAIGN_STATUS[status] ?? { label: status, tone: 'grey' as PillTone }
  return <Pill tone={s.tone}>{s.label}</Pill>
}

// --- Date range filter ---------------------------------------------------------------------------

export interface DateRangeValue {
  /** '7' | '30' | '90' | '365' | 'custom' */
  preset: string
  from?: string
  to?: string
}

export const RANGE_PRESETS: { id: string; label: string }[] = [
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: '90', label: 'Last 90 days' },
  { id: '365', label: 'Last 12 months' },
]

/** Query string for the API: ?range=30 or ?from=..&to=.. */
export const rangeQuery = (v: DateRangeValue) =>
  v.preset === 'custom' && v.from && v.to ? `from=${v.from}&to=${v.to}` : `range=${v.preset === 'custom' ? '30' : v.preset === 'all' ? '730' : v.preset}`

export const rangeLabel = (v: DateRangeValue) =>
  v.preset === 'custom' && v.from && v.to
    ? `${fmtDayKey(v.from)} to ${fmtDayKey(v.to)}`
    : v.preset === 'all'
      ? 'All time'
      : (RANGE_PRESETS.find((p) => p.id === v.preset)?.label ?? 'Last 30 days')

/** The "Last 30 days" drop-down: presets plus a custom from / to range. */
export function DateRangePicker({
  value,
  onChange,
  max,
  includeAll = false,
  className = '',
}: {
  className?: string
  value: DateRangeValue
  onChange: (v: DateRangeValue) => void
  max?: string
  /** Adds an "All time" choice. */
  includeAll?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(value.from ?? '')
  const [to, setTo] = useState(value.to ?? '')
  const ref = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const today = max ?? new Date().toISOString().slice(0, 10)
  // The panel is positioned against the viewport (not the button), so it is never cut off by a
  // parent, never runs off the left/right edge on a phone, and scrolls if the screen is short.
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)

  useEffect(() => {
    if (!open) return
    const place = () => {
      const b = btnRef.current?.getBoundingClientRect()
      if (!b) return
      const margin = 12
      const width = Math.min(288, window.innerWidth - margin * 2)
      const left = Math.max(margin, Math.min(b.right - width, window.innerWidth - width - margin))
      const top = b.bottom + 8
      setPos({ top, left, width, maxHeight: Math.max(220, window.innerHeight - top - margin) })
    }
    place()
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  const badCustom = !from || !to || from > to
  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-full max-w-full items-center gap-2.5 rounded-xl border border-hairline bg-white px-3.5 text-[13.5px] font-semibold whitespace-nowrap text-ink-900 shadow-sm hover:border-brand-400"
      >
        <ZIcon d={ZP.calendar} size={17} className="shrink-0 text-brand-600" />
        <span className="min-w-0 flex-1 truncate text-left">{rangeLabel(value)}</span>
        <ZIcon d={ZP.chevronDown} size={15} className="shrink-0 text-ink-400" />
      </button>
      {open && pos && (
        <div
          role="dialog"
          aria-label="Choose a date range"
          style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}
          className="card fixed z-50 overflow-y-auto overscroll-contain p-2 shadow-[var(--shadow-pop)]"
        >
          {[...RANGE_PRESETS, ...(includeAll ? [{ id: 'all', label: 'All time' }] : [])].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChange({ preset: p.id })
                setOpen(false)
              }}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-ice-50 ${value.preset === p.id ? 'font-bold text-brand-700' : 'text-ink-700'}`}
            >
              {p.label}
              {value.preset === p.id && <ZIcon d={ZP.check} size={16} />}
            </button>
          ))}
          <div className="mt-1 border-t border-hairline px-3 pt-3 pb-2">
            <p className="mb-2 text-xs font-semibold tracking-wide text-ink-400 uppercase">Custom range</p>
            <div className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
              <label className="min-w-0 text-xs text-ink-500">
                From
                <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1 min-w-0 !px-2`} />
              </label>
              <label className="min-w-0 text-xs text-ink-500">
                To
                <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1 min-w-0 !px-2`} />
              </label>
            </div>
            <button
              type="button"
              disabled={badCustom}
              onClick={() => {
                onChange({ preset: 'custom', from, to })
                setOpen(false)
              }}
              className={buttonClass('primary', 'mt-3 w-full')}
            >
              Apply range
            </button>
            {from && to && from > to && <p className="mt-1 text-xs text-red-700">The start date is after the end date.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
