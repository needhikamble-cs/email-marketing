'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { Alert, Card, PageTitle, Spinner, StatusPill } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import type { CampaignSummary } from '@/lib/campaigns'
import { fmtDayKey, fmtNum, istDayKey } from '@/lib/format'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const pad = (n: number) => String(n).padStart(2, '0')
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

/** Drafts and live campaigns open the wizard; finished ones open their report. */
const hrefFor = (c: CampaignSummary) => (c.status === 'draft' || c.status === 'sending' ? `/campaigns/${c.id}` : `/reports/${c.id}`)

const CHIP: Record<string, string> = {
  sent: 'bg-emerald-50 text-emerald-800',
  sending: 'bg-blue-50 text-blue-800',
  draft: 'bg-amber-50 text-amber-800',
  stopped: 'bg-amber-50 text-amber-800',
  failed: 'bg-red-50 text-red-800',
  interrupted: 'bg-red-50 text-red-800',
}
const DOT: Record<string, string> = {
  sent: 'bg-emerald-500',
  sending: 'bg-blue-500',
  draft: 'bg-amber-500',
  stopped: 'bg-amber-500',
  failed: 'bg-red-500',
  interrupted: 'bg-red-500',
}

/** The day a campaign belongs on: when it went out, or when the draft was started. */
const dayOf = (c: CampaignSummary) => istDayKey(new Date(c.startedAt ?? c.createdAt))

export default function CalendarPage() {
  const todayKey = istDayKey(new Date())
  const [ty, tm] = todayKey.split('-').map(Number)
  const [view, setView] = useState({ y: ty, m: tm - 1 })
  const [selected, setSelected] = useState(todayKey)
  const [items, setItems] = useState<CampaignSummary[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    void fetch('/api/campaigns')
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error ?? 'Could not load campaigns.')
        return d
      })
      .then((d) => live && setItems(d.campaigns ?? []))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load campaigns.'))
    return () => {
      live = false
    }
  }, [])

  const byDay = useMemo(() => {
    const m = new Map<string, CampaignSummary[]>()
    for (const c of items ?? []) {
      const k = dayOf(c)
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return m
  }, [items])

  // Monday-first grid: blanks before the 1st, then every day of the month.
  const first = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  const monthCount = (items ?? []).filter((c) => dayOf(c).startsWith(`${view.y}-${pad(view.m + 1)}-`)).length
  const selectedItems = byDay.get(selected) ?? []

  function go(delta: number) {
    const d = new Date(Date.UTC(view.y, view.m + delta, 1))
    setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() })
  }
  function today() {
    setView({ y: ty, m: tm - 1 })
    setSelected(todayKey)
  }

  const navBtn = 'flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-white text-ink-700 shadow-sm hover:border-brand-400 hover:text-brand-700'

  return (
    <div className="space-y-5">
      <PageTitle title="Calendar" subtitle="Your campaigns by date. Sent campaigns show the day they went out. Drafts show the day they were started." />

      {error && <Alert tone="error">{error}</Alert>}

      <Card
        title={
          <span className="flex items-center gap-2">
            <ZIcon d={ZP.calendar} size={18} className="text-brand-600" />
            {MONTHS[view.m]} {view.y}
          </span>
        }
        subtitle={items ? `${fmtNum(monthCount)} campaign${monthCount === 1 ? '' : 's'} this month` : undefined}
        actions={
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous month" className={navBtn}>
              <ZIcon d="M15 6l-6 6 6 6" size={16} />
            </button>
            <button type="button" onClick={today} className="h-9 rounded-full border border-hairline bg-white px-3.5 text-[13px] font-semibold text-ink-900 shadow-sm hover:border-brand-400">
              Today
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next month" className={navBtn}>
              <ZIcon d={ZP.chevronRight} size={16} />
            </button>
          </>
        }
      >
        {!items && !error ? (
          <p className="flex items-center gap-2 py-10 text-sm text-ink-500">
            <Spinner /> Loading campaigns…
          </p>
        ) : (
          <div role="grid" aria-label={`${MONTHS[view.m]} ${view.y}`}>
            <div role="row" className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] font-semibold tracking-wide text-ink-400 uppercase sm:text-xs">
              {WEEKDAYS.map((w) => (
                <div key={w} role="columnheader">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((d, i) => {
                if (d == null) return <div key={`b${i}`} className="min-h-[52px] rounded-lg bg-ice-50/40 sm:min-h-[96px]" />
                const k = keyOf(view.y, view.m, d)
                const list = byDay.get(k) ?? []
                const isToday = k === todayKey
                const isSel = k === selected
                return (
                  <button
                    key={k}
                    type="button"
                    role="gridcell"
                    aria-selected={isSel}
                    aria-label={`${fmtDayKey(k)}, ${list.length} campaign${list.length === 1 ? '' : 's'}`}
                    onClick={() => setSelected(k)}
                    className={`flex min-h-[52px] min-w-0 flex-col items-stretch gap-1 overflow-hidden rounded-lg border p-1 text-left transition sm:min-h-[96px] sm:p-1.5 ${
                      isSel ? 'border-brand-600 bg-brand-50/60' : 'border-hairline bg-white hover:border-brand-400'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center self-start rounded-full text-[12px] font-semibold sm:text-[13px] ${
                        isToday ? 'bg-brand-600 text-white' : 'text-ink-900'
                      }`}
                    >
                      {d}
                    </span>
                    {/* phones: coloured dots. wider screens: the campaign names */}
                    <span className="flex flex-wrap gap-0.5 sm:hidden">
                      {list.slice(0, 4).map((c) => (
                        <span key={c.id} className={`h-1.5 w-1.5 rounded-full ${DOT[c.status] ?? 'bg-ink-400'}`} />
                      ))}
                    </span>
                    <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                      {list.slice(0, 2).map((c) => (
                        <span key={c.id} className={`truncate rounded px-1.5 py-0.5 text-[11px] leading-tight font-semibold ${CHIP[c.status] ?? 'bg-ice-50 text-ink-700'}`} title={c.name || 'Untitled campaign'}>
                          {c.name || 'Untitled campaign'}
                        </span>
                      ))}
                      {list.length > 2 && <span className="px-1.5 text-[11px] font-semibold text-ink-500">+{list.length - 2} more</span>}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </Card>

      <Card title={fmtDayKey(selected)} subtitle={selected === todayKey ? 'Today' : undefined}>
        {selectedItems.length === 0 ? (
          <p className="py-2 text-sm text-ink-500">
            No campaigns on this day.{' '}
            <Link href="/campaigns/new" className="font-semibold text-brand-700 underline">
              Create a campaign
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-hairline">
            {selectedItems.map((c) => (
              <li key={c.id}>
                <Link href={hrefFor(c)} className="flex items-center gap-3 py-2.5 hover:bg-ice-50/60">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink-900" title={c.name}>
                    {c.name || 'Untitled campaign'}
                  </span>
                  <StatusPill status={c.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
