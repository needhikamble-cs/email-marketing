'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { Alert, Button, Card, Spinner, inputClass } from '@/components/ui'
import type { CampaignStatus, CampaignSummary } from '@/lib/campaigns'

const STATUS: Record<CampaignStatus, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-hairline text-ink-700' },
  sending: { label: 'Sending', cls: 'bg-brand-100 text-brand-700' },
  sent: { label: 'Sent', cls: 'bg-leaf-100 text-leaf-700' },
  stopped: { label: 'Stopped', cls: 'bg-amber-100 text-amber-800' },
  failed: { label: 'Failed', cls: 'bg-red-100 text-red-800' },
  interrupted: { label: 'Interrupted', cls: 'bg-red-100 text-red-800' },
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl text-brand-700">Campaigns</h1>
          <p className="mt-1 text-sm text-ink-500">
            Drafts are saved automatically, so you can leave and come back.
          </p>
        </div>
        <Link
          href="/campaigns/new"
          className="inline-flex items-center rounded bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900"
        >
          + New campaign
        </Link>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card
        title={loading ? 'Loading…' : `${shown.length} of ${items.length} campaign${items.length === 1 ? '' : 's'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              className={`${inputClass} w-40`}
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'all' | CampaignStatus)}
            >
              <option value="all">All statuses</option>
              {(Object.keys(STATUS) as CampaignStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS[s].label}
                </option>
              ))}
            </select>
            <input
              className={`${inputClass} w-56`}
              placeholder="Search name or subject…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        }
      >
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-ink-500">
            <Spinner /> Loading…
          </p>
        ) : items.length === 0 ? (
          <p className="text-sm text-ink-500">No campaigns yet. Start one with “New campaign”.</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-ink-500">No campaign matches.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {shown.map((c) => {
              const s = STATUS[c.status]
              return (
                <div key={c.id} className="flex flex-wrap items-center gap-4 py-3">
                  <div className="min-w-64 flex-1">
                    <p className="font-semibold text-ink-900">
                      <Link href={`/campaigns/${c.id}`} className="hover:text-brand-700 hover:underline">
                        {c.name || 'Untitled campaign'}
                      </Link>
                      <span className={`ml-2 rounded px-2 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
                    </p>
                    {c.subject && <p className="mt-0.5 text-sm text-ink-500">Subject: {c.subject}</p>}
                    <p className="mt-0.5 text-xs text-ink-400">
                      Updated {fmt(c.updatedAt)}
                      {c.recipientCount > 0 && <> · {c.recipientCount.toLocaleString('en-IN')} recipients</>}
                      {c.counts && (
                        <>
                          {' '}
                          · {c.counts.sent} sent
                          {c.counts.failed > 0 && <>, {c.counts.failed} failed</>}
                          {c.counts.skipped > 0 && <>, {c.counts.skipped} skipped</>}
                        </>
                      )}
                    </p>
                    {c.status === 'interrupted' && (
                      <p className="mt-1 text-xs text-red-700">
                        The server stopped while this was sending. Check Send logs to see who received it.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {busyId === c.id && <Spinner className="text-ink-400" />}
                    <Link
                      href={`/campaigns/${c.id}`}
                      className="rounded border border-brand-700 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                    >
                      {c.status === 'draft' ? 'Continue' : c.status === 'sending' ? 'View progress' : 'Open'}
                    </Link>
                    {c.status !== 'draft' && (
                      <Link
                        href={`/reports/${c.id}`}
                        className="rounded px-3 py-1.5 text-sm font-semibold text-ink-500 hover:bg-shell hover:text-ink-900"
                      >
                        Report
                      </Link>
                    )}
                    <Button variant="ghost" disabled={busyId === c.id} onClick={() => void duplicate(c)}>
                      Duplicate
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={busyId === c.id || c.status === 'sending'}
                      onClick={() => void remove(c)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
