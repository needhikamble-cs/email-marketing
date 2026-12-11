'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { Alert, Button, PageTitle, Spinner, StatusPill, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtDateTime, fmtNum } from '@/lib/format'
import type { CampaignStatus, CampaignSummary } from '@/lib/campaigns'

export default function CampaignsPage() {
  const [items, setItems] = useState<CampaignSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | CampaignStatus>('all')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setItems(data.campaigns ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the campaigns.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(
      (c) =>
        (filter === 'all' || c.status === filter) &&
        (!q || c.name.toLowerCase().includes(q) || c.subject.toLowerCase().includes(q)),
    )
  }, [items, query, filter])

  async function duplicate(c: CampaignSummary) {
    setBusyId(c.id)
    setError('')
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duplicateOf: c.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not duplicate the campaign.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate the campaign.')
    } finally {
      setBusyId('')
    }
  }

  async function remove(c: CampaignSummary) {
    const sent = c.status !== 'draft'
    if (
      !confirm(
        sent
          ? `Remove "${c.name || 'Untitled'}" from this list? Its send logs stay available under Send logs.`
          : `Delete the draft "${c.name || 'Untitled'}"? This cannot be undone.`,
      )
    )
      return
    setBusyId(c.id)
    setError('')
    try {
      const res = await fetch(`/api/campaigns?id=${encodeURIComponent(c.id)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).error ?? 'Could not delete the campaign.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the campaign.')
    } finally {
      setBusyId('')
    }
  }

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: items.length }
    for (const c of items) m[c.status] = (m[c.status] ?? 0) + 1
    return m
  }, [items])
  const FILTERS: { id: 'all' | CampaignStatus; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'draft', label: 'Drafts' },
    { id: 'sending', label: 'Sending' },
    { id: 'sent', label: 'Sent' },
    { id: 'stopped', label: 'Stopped' },
    { id: 'failed', label: 'Failed' },
    { id: 'interrupted', label: 'Interrupted' },
  ]

  return (
    <div>
      <PageTitle
        title="Campaigns"
        subtitle="Drafts are saved automatically, so you can leave and come back."
        actions={
          <Link
            href="/campaigns/new"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-700 to-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-95"
          >
            <ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> New campaign
          </Link>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            {FILTERS.filter((f) => f.id === 'all' || (counts[f.id] ?? 0) > 0 || filter === f.id).map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                  filter === f.id ? 'bg-brand-700 text-white' : 'bg-ice-100 text-ink-700 hover:bg-ice-200'
                }`}
              >
                {f.label} <span className={filter === f.id ? 'text-white/75' : 'text-ink-400'}>{fmtNum(counts[f.id] ?? 0)}</span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <ZIcon d={ZP.search} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
            <input
              className={`${inputClass} !rounded-full !pl-9`}
              placeholder="Search name or subject…"
              aria-label="Search campaigns"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="px-2 py-1 sm:px-3">
          {loading ? (
            <p className="flex items-center gap-2 px-3 py-8 text-sm text-ink-500">
              <Spinner /> Loading…
            </p>
          ) : items.length === 0 ? (
            <div className="px-3 py-12 text-center">
              <p className="text-[15px] font-semibold text-ink-900">No campaigns yet</p>
              <p className="mt-1 text-sm text-ink-500">Start one with “New campaign”.</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-ink-500">No campaign matches.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {shown.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-xl px-3 py-4 hover:bg-ice-50/60">
                  <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-leaf-100 to-ice-200 text-brand-600 sm:flex">
                    <ZIcon d={ZP.mail} size={22} />
                  </span>
                  <div className="min-w-60 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-ink-900">
                      <Link href={`/campaigns/${c.id}`} className="hover:text-brand-700 hover:underline">
                        {c.name || 'Untitled campaign'}
                      </Link>
                      <StatusPill status={c.status} />
                    </p>
                    {c.subject && <p className="mt-0.5 truncate text-sm text-ink-500">Subject: {c.subject}</p>}
                    <p className="mt-0.5 text-xs text-ink-400">
                      Updated {fmtDateTime(c.updatedAt)}
                      {c.recipientCount > 0 && <> · {fmtNum(c.recipientCount)} recipients</>}
                      {c.counts && (
                        <>
                          {' '}
                          · {fmtNum(c.counts.sent)} sent
                          {c.counts.failed > 0 && <>, {fmtNum(c.counts.failed)} failed</>}
                          {c.counts.skipped > 0 && <>, {fmtNum(c.counts.skipped)} skipped</>}
                        </>
                      )}
                    </p>
                    {c.status === 'interrupted' && (
                      <p className="mt-1 text-xs text-red-700">The server stopped while this was sending. Check Send logs to see who received it.</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 sm:gap-2">
                    {busyId === c.id && <Spinner className="text-ink-400" />}
                    <Link
                      href={`/campaigns/${c.id}`}
                      className="rounded-xl border border-brand-600/50 px-3 py-1.5 text-[13px] font-semibold text-brand-700 transition-colors hover:bg-brand-50 sm:px-3.5 sm:text-sm"
                    >
                      {c.status === 'draft' ? 'Continue' : c.status === 'sending' ? 'View progress' : 'Open'}
                    </Link>
                    {c.status !== 'draft' && (
                      <Link href={`/reports/${c.id}`} className="rounded-xl px-2.5 py-1.5 text-[13px] font-semibold text-ink-500 transition-colors hover:bg-ice-100 hover:text-ink-900 sm:px-3 sm:text-sm">
                        Report
                      </Link>
                    )}
                    <Button variant="ghost" className="!px-2.5 !text-[13px] sm:!px-4 sm:!text-sm" disabled={busyId === c.id} onClick={() => void duplicate(c)}>
                      Duplicate
                    </Button>
                    <Button variant="ghost" className="!px-2.5 !text-[13px] sm:!px-4 sm:!text-sm" disabled={busyId === c.id || c.status === 'sending'} onClick={() => void remove(c)}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!loading && items.length > 0 && (
          <p className="border-t border-hairline px-5 py-3 text-xs text-ink-400">
            Showing {fmtNum(shown.length)} of {fmtNum(items.length)} campaign{items.length === 1 ? '' : 's'}
          </p>
        )}
      </div>
    </div>
  )
}
