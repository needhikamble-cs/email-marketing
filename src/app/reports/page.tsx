'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Alert, Card, Spinner } from '@/components/ui'
import type { CampaignSummary } from '@/lib/campaigns'
import { formatRate, type Rates } from '@/lib/reportRates'
import type { CampaignStats } from '@/lib/reports'

type Row = CampaignSummary & { stats: CampaignStats; rates: Rates; trackingOn?: boolean; clickableLinks?: number }
const fmt = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—'

/** Count with its rate beneath, e.g. "1" and "25.0%". */
function Cell({ n, rate, off }: { n: number; rate: number | null; off?: string }) {
  if (off) {
    return (
      <td className="px-3 py-2.5 text-right text-xs text-ink-400" title={off}>
        {off}
      </td>
    )
  }
  return (
    <td className="tabular px-3 py-2.5 text-right">
      <div className="font-semibold text-ink-900">{n.toLocaleString('en-IN')}</div>
      <div className="text-xs text-ink-400">{formatRate(rate)}</div>
    </td>
  )
}

export default function ReportsPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [bounceConfigured, setBounceConfigured] = useState(true)

  useEffect(() => {
    void fetch('/api/reports')
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error)
        setRows(d.campaigns ?? [])
        setBounceConfigured(d.bounceConfigured !== false)
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the reports.'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl text-brand-700">Reports</h1>
        <p className="mt-1 text-sm text-ink-500">
          How each campaign performed. Each percentage is out of the messages accepted by the mail server (Sent), and
          counts each recipient once.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {!loading && !bounceConfigured && rows.length > 0 && (
        <Alert tone="warn" title="Bounces are not being collected yet">
          &ldquo;Delivered&rdquo; means the recipient&rsquo;s mail server accepted the email. Because the bounce reader is not set
          up, emails that fail afterwards are not taken out of Delivered, and &ldquo;Bounced&rdquo; will stay at zero whatever
          happened. Ask IT for the Microsoft Graph settings (README, &ldquo;Bounces and delivery receipts&rdquo;).
        </Alert>
      )}
      <Card title={loading ? 'Loading…' : `${rows.length} sent campaign${rows.length === 1 ? '' : 's'}`}>
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-ink-500">Nothing has been sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-hairline text-left text-xs tracking-wide text-ink-400 uppercase">
                  <th className="py-2 pr-3 font-semibold">Campaign</th>
                  <th className="px-3 py-2 font-semibold">Sent on</th>
                  <th className="px-3 py-2 text-right font-semibold">Sent</th>
                  <th className="px-3 py-2 text-right font-semibold">Delivered{bounceConfigured ? '' : '*'}</th>
                  <th className="px-3 py-2 text-right font-semibold">Opened</th>
                  <th className="px-3 py-2 text-right font-semibold">Clicked</th>
                  <th className="px-3 py-2 text-right font-semibold">Bounced{bounceConfigured ? '' : '*'}</th>
                  <th className="px-3 py-2 text-right font-semibold">Unsub.</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const s = c.stats
                  const none = s.attempted === 0
                  return (
                    <tr key={c.id} className="border-b border-hairline last:border-0">
                      <td className="py-2.5 pr-3">
                        <Link href={`/reports/${c.id}`} className="font-semibold text-brand-700 hover:underline">
                          {c.name || 'Untitled'}
                        </Link>
                        {none && <span className="ml-2 text-xs text-ink-400">no tracking data</span>}
                      </td>
                      <td className="px-3 py-2.5 text-ink-500">{fmt(c.startedAt ?? c.updatedAt)}</td>
                      <td className="tabular px-3 py-2.5 text-right">{s.sent.toLocaleString('en-IN')}</td>
                      <Cell n={s.delivered} rate={c.rates.delivery} />
                      <Cell n={s.opened} rate={c.rates.open} off={c.trackingOn === false ? 'tracking off' : undefined} />
                      <Cell
                        n={s.clicked}
                        rate={c.rates.click}
                        off={c.trackingOn === false ? 'tracking off' : c.clickableLinks === 0 && s.clicked === 0 ? 'no links' : undefined}
                      />
                      <Cell n={s.bounced} rate={c.rates.bounce} />
                      <Cell n={s.unsubscribed} rate={c.rates.unsubscribe} />
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
