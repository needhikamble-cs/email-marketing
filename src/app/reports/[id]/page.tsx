'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import { Funnel, TimelineChart, type Bucket } from '@/components/reports/Charts'
import { Alert, Button, Card, Spinner, inputClass } from '@/components/ui'
import type { CampaignSummary } from '@/lib/campaigns'
import { sendBlockMessage, type BaseUrlProblem } from '@/lib/baseUrlMessages'
import { formatRate, type Rates } from '@/lib/reportRates'
import type { CampaignStats, RecipientRow } from '@/lib/reports'
import { FILTERS, type PrimaryStatus, type StatusFilter } from '@/lib/reportStatus'

interface BounceStatus {
  configured: boolean
  mailbox: string
  lastSyncAt?: string
  lastResult?: {
    checked: number
    bounceEmails: number
    newBounces: number
    unmatched: number
    suppressed: number
    deliveryReceipts?: number
    relayed?: number
  }
  lastError?: string
  autoSuppress: boolean
}

interface Report {
  campaign: CampaignSummary
  trackingOn: boolean
  /** Web links in the email that clicks can be recorded on (the unsubscribe link does not count). */
  clickableLinks: number
  stats: CampaignStats
  rates: Rates
  ignored: { opens: number; clicks: number }
  baseUrlProblem: BaseUrlProblem
  timeline: { unit: 'hour' | 'day'; buckets: Bucket[] }
  topLinks: { url: string; clicks: number; people: number }[]
  bounce: BounceStatus
}

const FILTER_LABEL: Record<StatusFilter, string> = {
  all: 'All',
  sent: 'Sent (accepted)',
  delivered: 'Delivered',
  unconfirmed: 'No receipt yet',
  bounced: 'Bounced',
  hard: 'Hard bounce',
  soft: 'Soft bounce',
  unopened: 'Unopened',
  opened: 'Opened',
  clicked: 'Clicked',
  unsubscribed: 'Unsubscribed',
  failed: 'Failed',
  skipped: 'Skipped',
}

/** Status badges always carry a text label, so colour is never the only signal. */
const BADGE: Record<PrimaryStatus, string> = {
  unsubscribed: 'bg-amber-100 text-amber-800',
  'bounced-hard': 'bg-red-100 text-red-800',
  'bounced-soft': 'bg-orange-100 text-orange-800',
  clicked: 'bg-leaf-100 text-leaf-700',
  opened: 'bg-brand-100 text-brand-700',
  delivered: 'bg-leaf-100 text-leaf-700',
  accepted: 'bg-shell text-ink-500',
  failed: 'bg-red-100 text-red-800',
  skipped: 'bg-hairline text-ink-500',
  pending: 'bg-hairline text-ink-500',
}

const fmtDt = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
        timeZone: 'Asia/Kolkata',
      })
    : '—'

const PAGE_SIZE = 50

/** A headline number with its rate underneath. */
function Rated({
  label, value, rate, note, tone,
}: { label: string; value: number | string; rate: string; note?: string; tone?: string }) {
  return (
    <div className="border border-hairline bg-white px-4 py-3">
      <div className={`tabular font-serif text-2xl ${tone ?? 'text-brand-700'}`}>
        {typeof value === 'number' ? value.toLocaleString('en-IN') : value}
      </div>
      <div className="mt-0.5 text-xs tracking-wide text-ink-400 uppercase">{label}</div>
      {rate && <div className="tabular mt-1 text-sm font-semibold text-ink-700">{rate}</div>}
      {note && <div className="mt-0.5 text-xs text-ink-400">{note}</div>}
    </div>
  )
}

export default function ReportDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [filter, setFilter] = useState<StatusFilter>('all')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [recipients, setRecipients] = useState<RecipientRow[]>([])
  const [total, setTotal] = useState(0)
  const [tableLoading, setTableLoading] = useState(false)

  const [checking, setChecking] = useState(false)
  const [checkMsg, setCheckMsg] = useState('')

  const loadReport = useCallback(async () => {
    try {
      const res = await fetch(`/api/reports?id=${encodeURIComponent(id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load this report.')
      setReport(data)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this report.')
    } finally {
      setLoading(false)
    }
  }, [id])

  const loadRecipients = useCallback(async () => {
    setTableLoading(true)
    try {
      const params = new URLSearchParams({
        campaignId: id, status: filter, q: search, page: String(page), pageSize: String(PAGE_SIZE),
      })
      const res = await fetch(`/api/reports/recipients?${params}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setRecipients(data.recipients)
      setTotal(data.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the recipients.')
    } finally {
      setTableLoading(false)
    }
  }, [id, filter, search, page])

  useEffect(() => { void loadReport() }, [loadReport])
  useEffect(() => { void loadRecipients() }, [loadRecipients])

  // Opens and clicks are saved the moment they happen, so refresh every 10 seconds while the page is on screen.
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const refreshNow = useCallback(async () => {
    setRefreshing(true)
    try {
      await Promise.all([loadReport(), loadRecipients()])
      setUpdatedAt(new Date())
    } finally {
      setRefreshing(false)
    }
  }, [loadReport, loadRecipients])
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshNow()
    }, 10_000)
    return () => clearInterval(t)
  }, [refreshNow])

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setSearch(q) }, 300)
    return () => clearTimeout(t)
  }, [q])

  async function checkBounces() {
    setChecking(true)
    setCheckMsg('')
    try {
      const res = await fetch('/api/bounces', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'The bounce check failed.')
      const r = data.result
      setCheckMsg(`Checked ${r.checked} mailbox messages: ${r.deliveryReceipts ?? 0} new delivery receipt${(r.deliveryReceipts ?? 0) === 1 ? '' : 's'}, ${r.newBounces} new bounce${r.newBounces === 1 ? '' : 's'} recorded` +
        (r.suppressed ? `, ${r.suppressed} address${r.suppressed === 1 ? '' : 'es'} added to do-not-send` : '') +
        (r.unmatched ? `, ${r.unmatched} bounce email${r.unmatched === 1 ? '' : 's'} could not be matched to a recipient` : '') + '.')
      await Promise.all([loadReport(), loadRecipients()])
    } catch (err) {
      setCheckMsg(err instanceof Error ? err.message : 'The bounce check failed.')
    } finally {
      setChecking(false)
    }
  }

  if (loading) return <p className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading report…</p>
  if (!report) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error || 'Report not found.'}</Alert>
        <Link href="/reports" className="text-sm text-brand-700 hover:underline">← All reports</Link>
      </div>
    )
  }

  const { stats: s, campaign: c, bounce, rates: r, ignored } = report
  const noData = s.attempted === 0 && s.skipped === 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const exportHref = `/api/reports/export?campaignId=${encodeURIComponent(id)}&status=${filter}&q=${encodeURIComponent(search)}`
  const counts: Record<StatusFilter, number> = {
    all: s.attempted + s.skipped, sent: s.sent, delivered: s.delivered, unconfirmed: s.unconfirmed, bounced: s.bounced, hard: s.hardBounced,
    soft: s.softBounced, unopened: s.unopened, opened: s.opened, clicked: s.clicked, unsubscribed: s.unsubscribed,
    failed: s.failed, skipped: s.skipped,
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/reports" className="text-sm text-brand-700 hover:underline">← All reports</Link>
        <h1 className="mt-1 font-serif text-2xl text-brand-700">{c.name || 'Untitled campaign'}</h1>
        <p className="mt-1 text-sm text-ink-500">
          {c.subject && <>Subject: {c.subject} · </>}
          Sent {fmtDt(c.startedAt ?? c.updatedAt)} IST · status {c.status}
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-500">
          <span>Updates by itself every 10 seconds{updatedAt ? ` · last updated ${updatedAt.toLocaleTimeString('en-IN')}` : ''}</span>
          <Button variant="secondary" disabled={refreshing} onClick={() => void refreshNow()} className="!px-3 !py-1 !text-xs">
            {refreshing ? 'Refreshing…' : 'Refresh now'}
          </Button>
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {noData ? (
        <Alert tone="info" title="No tracking data for this campaign">
          It was sent before tracking was added, or nothing was sent. Download its result file from Send logs.
        </Alert>
      ) : (
        <>
          {report.baseUrlProblem && (
            <Alert tone="warn" title="Open, click and unsubscribe links could not work for this campaign">
              {sendBlockMessage(report.baseUrlProblem)} If this campaign was sent while that was the case, zero opens and
              clicks are expected: recipients could not reach the links.
            </Alert>
          )}

          {!report.trackingOn && (
            <Alert tone="warn" title="Open and click tracking was switched off for this campaign">
              &ldquo;Track opens and clicks&rdquo; was not ticked when it was sent, so no pixel or tracked links were added and
              opens and clicks could never be recorded. Tick it in Setup for the next campaign. Unsubscribe still works.
            </Alert>
          )}
          {report.trackingOn && report.clickableLinks === 0 && (
            <Alert tone="warn" title="This email has no web link to click">
              Apart from Unsubscribe, the email has no http or https link, so the Clicked count cannot rise whatever
              recipients do. Add at least one real link (website, report, contact page) to the template to track clicks.
            </Alert>
          )}
          {report.trackingOn && s.sent > 0 && s.opened === 0 && ignored.opens === 0 && ignored.clicks === 0 && (
            <Alert tone="info" title="No open or click has reached the server yet">
              Nothing has been recorded, not even by mail scanners. That is normal in the first minutes. If it stays at zero:
              many mail apps (Outlook especially) do not load images until the person clicks &ldquo;Download pictures&rdquo;,
              so an email can be read without an open being recorded. A click is always recorded. Opening the email in
              Gmail or the phone mail app usually records an open within seconds.
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Rated label="Total sent" value={s.sent} rate="accepted by mail server" />
            <Rated
              label="Delivered"
              value={s.delivered}
              rate={formatRate(r.delivery)}
              tone="text-leaf-600"
              note={`${s.receipts} with receipt`}
            />
            <Rated
              label="Opened"
              value={report.trackingOn ? s.opened : 'off'}
              rate={report.trackingOn ? formatRate(r.open) : ''}
              note={report.trackingOn ? `${s.totalOpens} total opens` : ''}
            />
            <Rated
              label="Clicked"
              value={report.trackingOn ? s.clicked : 'off'}
              rate={report.trackingOn ? formatRate(r.click) : ''}
              note={report.trackingOn ? `${s.totalClicks} total clicks` : ''}
            />
            <Rated
              label="Bounced"
              value={s.bounced}
              rate={formatRate(r.bounce)}
              tone={s.bounced ? 'text-red-700' : 'text-ink-400'}
              note={`${s.hardBounced} hard, ${s.softBounced} soft`}
            />
            <Rated
              label="Unsubscribed"
              value={s.unsubscribed}
              rate={formatRate(r.unsubscribe)}
              tone={s.unsubscribed ? 'text-amber-600' : 'text-ink-400'}
            />
          </div>
          <p className="-mt-3 text-xs text-ink-400">
            Every percentage is out of the {s.sent.toLocaleString('en-IN')} message{s.sent === 1 ? '' : 's'} sent (accepted by
            the mail server). Opened, clicked and the others count each recipient once; &ldquo;total&rdquo; counts every event.
            {s.failed > 0 && <> {s.failed} failed to send and are not in this total.</>}
            {s.skipped > 0 && <> {s.skipped} row{s.skipped === 1 ? '' : 's'} skipped before sending (blocked or do-not-send).</>}
          </p>

          <Alert tone="info" title="How to read these numbers">
            <ul className="ml-4 list-disc space-y-1">
              <li><strong>Sent</strong> means the mail server accepted the message. It does not prove the recipient received it.</li>
              <li>
                <strong>Delivered</strong> means the recipient&rsquo;s mail server accepted the message and it did not bounce.
                If a bounce is read later, that message is taken out of Delivered.{' '}
                {s.receipts > 0 && <><strong>{s.receipts}</strong> also {s.receipts === 1 ? 'has' : 'have'} a delivery receipt from the mail system.{' '}</>}
                {!bounce.configured && <strong>The bounce reader is not set up, so later bounces are not being collected.</strong>}
                {bounce.configured && s.relayed > 0 && <>{s.relayed} {s.relayed === 1 ? 'was' : 'were'} handed to another mail server that does not send receipts.</>}
              </li>
              <li>
                <strong>Opened</strong> can still be too high or too low: Apple Mail Privacy Protection and some scanners load
                images automatically, and many mail apps block images. Clicks are more reliable.
                {(ignored.opens > 0 || ignored.clicks > 0) && <> {ignored.opens} open{ignored.opens === 1 ? '' : 's'} and {ignored.clicks} click{ignored.clicks === 1 ? '' : 's'} from mail scanners were left out.</>}
              </li>
              {!report.trackingOn && <li>Open and click tracking was switched off for this campaign.</li>}
            </ul>
          </Alert>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Funnel" subtitle="Each bar as a share of messages sent. Unique recipients.">
              <Funnel
                steps={[
                  { label: 'Sent', value: s.sent },
                  { label: 'Delivered', value: s.delivered },
                  ...(report.trackingOn ? [{ label: 'Opened', value: s.opened }, { label: 'Clicked', value: s.clicked }] : []),
                ]}
              />
              <p className="mt-3 text-xs text-ink-400">
                Delivery rate {formatRate(r.delivery)} · open rate {formatRate(r.open)} · click rate {formatRate(r.click)} ·
                bounce rate {formatRate(r.bounce)} · unsubscribe rate {formatRate(r.unsubscribe)}
              </p>
            </Card>

            <Card title="Opens and clicks over time">
              {report.trackingOn ? (
                <TimelineChart buckets={report.timeline.buckets} unit={report.timeline.unit} />
              ) : (
                <p className="text-sm text-ink-500">Tracking was off for this campaign.</p>
              )}
            </Card>
          </div>

          {report.trackingOn && report.topLinks.length > 0 && (
            <Card title="Most clicked links">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-hairline text-left text-xs tracking-wide text-ink-400 uppercase">
                    <th className="py-2 font-semibold">Link</th>
                    <th className="px-3 py-2 text-right font-semibold">Clicks</th>
                    <th className="px-3 py-2 text-right font-semibold">People</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topLinks.map((l) => (
                    <tr key={l.url} className="border-b border-hairline last:border-0">
                      <td className="max-w-xl truncate py-2 text-ink-700" title={l.url}>{l.url}</td>
                      <td className="tabular px-3 py-2 text-right">{l.clicks}</td>
                      <td className="tabular px-3 py-2 text-right">{l.people}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {/* ---- bounce reading status ---- */}
      <Card
        title="Bounce checking"
        actions={bounce.configured ? (
          <Button variant="secondary" disabled={checking} onClick={() => void checkBounces()}>
            {checking && <Spinner />} Check for bounces now
          </Button>
        ) : undefined}
      >
        {bounce.configured ? (
          <div className="space-y-2 text-sm text-ink-700">
            <p>Reading <strong>{bounce.mailbox}</strong> through Microsoft Graph. Last check: <strong>{fmtDt(bounce.lastSyncAt)}</strong> IST.</p>
            {bounce.lastResult && (
              <p className="text-ink-500">
                Last result: {bounce.lastResult.checked} messages looked at, {bounce.lastResult.deliveryReceipts ?? 0} new delivery receipts,
                {' '}{bounce.lastResult.bounceEmails} bounce emails, {bounce.lastResult.newBounces} new, {bounce.lastResult.unmatched} not matched.
              </p>
            )}
            {bounce.lastError && <Alert tone="error" title="The last bounce check failed">{bounce.lastError}</Alert>}
            {checkMsg && <p className="text-ink-700">{checkMsg}</p>}
            <p className="text-xs text-ink-400">
              A bounce is only counted when it can be matched to an email we sent.
              {bounce.autoSuppress && ' Addresses that do not exist (permanent failure) are added to the do-not-send list automatically.'}
            </p>
          </div>
        ) : (
          <Alert tone="warn" title="Bounce reading is not set up">
            Without it, bounced addresses are never collected, so emails that fail after the mail server accepts them stay in
            &ldquo;Delivered&rdquo;, and &ldquo;Bounced&rdquo; stays at zero whatever happened. Ask IT for the Microsoft Graph
            settings described in the README, section &ldquo;Bounces and delivery receipts&rdquo;.
          </Alert>
        )}
      </Card>

      {/* ---- recipients ---- */}
      <Card
        title={`Recipients (${total.toLocaleString('en-IN')}${filter === 'all' && !search ? '' : ' matching'})`}
        actions={<a className="inline-flex items-center rounded border border-brand-700 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50" href={exportHref}>Export CSV</a>}
      >
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter recipients by status">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => { setFilter(f); setPage(1) }}
              className={`rounded border px-3 py-1.5 text-sm font-semibold ${
                filter === f ? 'border-brand-700 bg-brand-700 text-white' : 'border-hairline bg-white text-ink-700 hover:border-brand-700'
              }`}
            >
              {FILTER_LABEL[f]} <span className={filter === f ? 'text-white/80' : 'text-ink-400'}>{counts[f].toLocaleString('en-IN')}</span>
            </button>
          ))}
        </div>

        <div className="mb-4 flex items-center gap-3">
          <input className={`${inputClass} max-w-sm`} placeholder="Search email address…" value={q} onChange={(e) => setQ(e.target.value)} />
          {tableLoading && <Spinner className="text-ink-400" />}
        </div>

        <div className="overflow-x-auto border border-hairline">
          <table className="w-full text-sm">
            <thead className="bg-shell">
              <tr className="text-left">
                <th className="px-3 py-2 font-semibold">Email</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 text-right font-semibold">Opens</th>
                <th className="px-3 py-2 text-right font-semibold">Clicks</th>
                <th className="px-3 py-2 font-semibold">Sent (IST)</th>
                <th className="px-3 py-2 font-semibold">Last activity</th>
                <th className="px-3 py-2 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody>
              {recipients.map((r) => (
                <tr key={`${r.rowNumber}-${r.email}`} className="border-t border-hairline">
                  <td className="px-3 py-2">{r.email}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${BADGE[r.status]}`}>{r.statusLabel}</span>
                  </td>
                  <td className="tabular px-3 py-2 text-right">{r.opens}</td>
                  <td className="tabular px-3 py-2 text-right">{r.clicks}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink-500">{fmtDt(r.sentAt)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink-500">{fmtDt(r.lastActivity)}</td>
                  <td className="max-w-xs px-3 py-2 text-xs text-ink-500">{r.detail}</td>
                </tr>
              ))}
              {!tableLoading && recipients.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-400">No recipients match.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="mt-4 flex items-center gap-3 text-sm">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-ink-500">Page {page} of {pages}</span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
        <p className="mt-4 text-xs text-ink-400">Contains client email addresses. Treat as confidential.</p>
      </Card>
    </div>
  )
}
