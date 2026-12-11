'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'

import { EmptyState, SearchBox } from '@/components/library/kit'
import { Menu, MenuHeading } from '@/components/lists/Menu'
import { Funnel, TimelineChart, type Bucket } from '@/components/reports/Charts'
import { HowToRead, METRICS, MetricTile, ModeToggle, sentAtOf, type CampaignRow, type ValueMode } from '@/components/reports/ReportKit'
import { Alert, DateRangePicker, Spinner, StatusPill, rangeLabel, type DateRangeValue } from '@/components/ui'
import { Caret, ZIcon, ZP } from '@/components/zc/icons'
import { PageHeader, Pager, zButtonClass } from '@/components/zc/ui'
import { sendBlockMessage, type BaseUrlProblem } from '@/lib/baseUrlMessages'
import { fmtDateTime, fmtNum } from '@/lib/format'
import { formatRate, type Rates } from '@/lib/reportRates'
import type { CampaignStats, RecipientRow } from '@/lib/reports'
import type { PrimaryStatus } from '@/lib/reportStatus'
import { inDateRange } from '@/lib/reportsView'

interface Report {
  campaign: { id: string; name: string; subject: string; status: string; startedAt?: string; updatedAt: string }
  trackingOn: boolean
  clickableLinks: number
  stats: CampaignStats
  rates: Rates
  ignored: { opens: number; clicks: number }
  baseUrlProblem: BaseUrlProblem
  timeline: { unit: 'hour' | 'day'; buckets: Bucket[] }
  topLinks: { url: string; clicks: number; people: number }[]
  bounce: { configured: boolean }
}

type TabId = 'overview' | 'opened' | 'clicked' | 'bounced' | 'unsubscribed' | 'unopened'
const TABS: { id: TabId; label: string; status?: string; count?: (s: CampaignStats) => number }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'opened', label: 'Opened', status: 'opened', count: (s) => s.opened },
  { id: 'clicked', label: 'Clicked', status: 'clicked', count: (s) => s.clicked },
  { id: 'bounced', label: 'Bounced', status: 'bounced', count: (s) => s.bounced },
  { id: 'unsubscribed', label: 'Unsubscribed', status: 'unsubscribed', count: (s) => s.unsubscribed },
  { id: 'unopened', label: 'Not opened', status: 'unopened', count: (s) => s.unopened },
]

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

const PAGE_SIZE = 25

function CampaignReports() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const wantedId = params.get('id') ?? ''

  const [rows, setRows] = useState<CampaignRow[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [error, setError] = useState('')
  const [bounceConfigured, setBounceConfigured] = useState(true)
  const [range, setRange] = useState<DateRangeValue>({ preset: 'all' })
  const [pickerQuery, setPickerQuery] = useState('')
  const [mode, setMode] = useState<ValueMode>('pct')

  const [report, setReport] = useState<Report | null>(null)
  const [loadingReport, setLoadingReport] = useState(false)
  const [tab, setTab] = useState<TabId>('overview')
  const [bounceKind, setBounceKind] = useState<'bounced' | 'hard' | 'soft'>('bounced')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [recipients, setRecipients] = useState<RecipientRow[]>([])
  const [total, setTotal] = useState(0)
  const [tableLoading, setTableLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)

  useEffect(() => {
    void fetch('/api/reports')
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error)
        setRows(d.campaigns ?? [])
        setBounceConfigured(d.bounceConfigured !== false)
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the campaigns.'))
      .finally(() => setLoadingList(false))
  }, [])

  const sorted = useMemo(() => [...rows].sort((a, b) => sentAtOf(b).localeCompare(sentAtOf(a))), [rows])
  // The campaign being read: the one in the address, else the newest that has data, else the newest.
  const selected = useMemo(
    () => sorted.find((c) => c.id === wantedId) ?? sorted.find((c) => c.stats.attempted > 0) ?? sorted[0] ?? null,
    [sorted, wantedId],
  )
  const selectedId = selected?.id ?? ''

  const choose = useCallback(
    (id: string) => {
      setTab('overview')
      setQ('')
      setSearch('')
      setPage(1)
      router.replace(`${pathname}?id=${encodeURIComponent(id)}`, { scroll: false })
    },
    [router, pathname],
  )

  const loadReport = useCallback(
    async (quiet = false) => {
      if (!selectedId) return
      if (!quiet) setLoadingReport(true)
      try {
        const res = await fetch(`/api/reports?id=${encodeURIComponent(selectedId)}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Could not load this report.')
        setReport(data)
        setUpdatedAt(new Date())
        setError('')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load this report.')
      } finally {
        setLoadingReport(false)
      }
    },
    [selectedId],
  )
  useEffect(() => {
    setReport(null)
    void loadReport()
  }, [loadReport])

  const tabDef = TABS.find((t) => t.id === tab)!
  const statusParam = tab === 'bounced' ? bounceKind : (tabDef.status ?? 'all')

  const loadRecipients = useCallback(async () => {
    if (!selectedId || tab === 'overview') return
    setTableLoading(true)
    try {
      const qs = new URLSearchParams({ campaignId: selectedId, status: statusParam, q: search, page: String(page), pageSize: String(PAGE_SIZE) })
      const res = await fetch(`/api/reports/recipients?${qs}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setRecipients(data.recipients)
      setTotal(data.total)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the recipients.')
    } finally {
      setTableLoading(false)
    }
  }, [selectedId, tab, statusParam, search, page])
  useEffect(() => void loadRecipients(), [loadRecipients])

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setSearch(q) }, 300)
    return () => clearTimeout(t)
  }, [q])

  // Opens and clicks are saved the moment they happen, so refresh while the page is on screen.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') { void loadReport(true); void loadRecipients() }
    }, 15_000)
    return () => clearInterval(t)
  }, [loadReport, loadRecipients])

  const pickerList = useMemo(() => {
    const needle = pickerQuery.trim().toLowerCase()
    return sorted.filter((c) => inDateRange(sentAtOf(c), range) && (!needle || (c.name || '').toLowerCase().includes(needle) || c.subject.toLowerCase().includes(needle)))
  }, [sorted, range, pickerQuery])

  const s = report?.stats
  const noBounce = bounceConfigured ? '' : '*'
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const exportHref = selectedId ? `/api/reports/export?campaignId=${encodeURIComponent(selectedId)}&status=${statusParam}&q=${encodeURIComponent(search)}` : ''

  const title = (
    <Menu
      ariaLabel="Choose a campaign"
      menuClassName="w-[min(92vw,380px)]"
      className="flex max-w-[60vw] items-center gap-2 text-zc-title sm:max-w-[420px]"
      label={
        <>
          <span className="truncate">{selected ? selected.name || 'Untitled' : 'Choose a campaign'}</span>
          <Caret size={9} />
        </>
      }
    >
      {(close) => (
        <div>
          <MenuHeading>Campaign</MenuHeading>
          <div className="px-3 pb-2">
            <input
              autoFocus
              className="h-9 w-full rounded-lg border border-zc-line px-3 text-[14px] outline-none focus:border-brand-500"
              placeholder="Search campaigns…"
              aria-label="Search campaigns to read"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
            />
          </div>
          <ul className="max-h-72 overflow-y-auto" role="listbox" aria-label="Campaigns">
            {pickerList.length === 0 && <li className="px-4 py-3 text-[13px] text-zc-muted">No campaign matches.</li>}
            {pickerList.map((c) => (
              <li key={c.id} role="option" aria-selected={c.id === selectedId}>
                <button
                  type="button"
                  onClick={() => { choose(c.id); close() }}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-[14px] hover:bg-zc-hover ${c.id === selectedId ? 'bg-brand-50 font-semibold' : ''}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{c.name || 'Untitled'}</span>
                    <span className="block text-xs text-zc-muted">{fmtDateTime(sentAtOf(c))}</span>
                  </span>
                  <span className="tabular shrink-0 text-xs text-zc-muted">{fmtNum(c.stats.sent)} sent</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Menu>
  )

  const actions = (
    <>
      <ModeToggle value={mode} onChange={setMode} />
      <DateRangePicker value={range} onChange={setRange} includeAll className="!w-auto" />
      {selectedId && (
        <Link href={`/reports/${selectedId}`} className={zButtonClass('outline')}>
          Full report
        </Link>
      )}
      {selectedId && tab !== 'overview' && (
        <a href={exportHref} className={zButtonClass('primary')}>
          <ZIcon d={ZP.download} size={15} /> Export {tabDef.label.toLowerCase()}
        </a>
      )}
    </>
  )

  return (
    <div>
      <PageHeader crumbs={[{ label: 'Reports', href: '/reports/sent' }, { label: 'Campaign-based Reports' }]} title={title} titleText="Campaign-based Reports" titleSize={20} actions={actions} />

      <div className="px-5 pt-5 pb-10 lg:px-[22px]">
        {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}

        {loadingList ? (
          <p className="flex items-center gap-2 py-10 text-sm text-ink-500"><Spinner /> Loading…</p>
        ) : !selected ? (
          <EmptyState icon={ZP.reports} title="Nothing has been sent yet">Choose a campaign here after the first one goes out.</EmptyState>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[13px] text-zc-muted">
                  <StatusPill status={selected.status} />
                  <span>Sent {fmtDateTime(sentAtOf(selected))} IST</span>
                  {selected.subject && <span className="max-w-[420px] truncate">· Subject: {selected.subject}</span>}
                </p>
                <p className="mt-1 text-xs text-zc-muted">
                  Updates by itself every 15 seconds{updatedAt ? ` · last updated ${updatedAt.toLocaleTimeString('en-IN')}` : ''} · picker shows {rangeLabel(range).toLowerCase()}
                </p>
              </div>
              <button type="button" className={zButtonClass('outline')} onClick={() => { void loadReport(true); void loadRecipients() }}>
                <ZIcon d={ZP.replay} size={15} /> Refresh now
              </button>
            </div>

            {loadingReport && !report ? (
              <p className="flex items-center gap-2 py-10 text-sm text-ink-500"><Spinner /> Loading report…</p>
            ) : report && s ? (
              <>
                {s.attempted === 0 && s.skipped === 0 ? (
                  <Alert tone="info" title="No tracking data for this campaign">It was sent before tracking was added, or nothing was sent. Download its result file from Send logs.</Alert>
                ) : (
                  <>
                    <div className="mb-5 grid grid-cols-2 gap-2.5 min-[560px]:grid-cols-3 lg:grid-cols-6">
                      <div className="min-w-0 rounded-xl border border-zc-hairline bg-white px-3 py-2 text-center" title="Messages the recipient's mail server accepted">
                        <div className="tabular text-[18px] leading-tight font-bold text-ink-900">{fmtNum(s.sent)}</div>
                        <div className="text-[12.5px] text-zc-muted">Sent</div>
                        <div className="mt-1.5 h-1 rounded-full bg-brand-600" aria-hidden />
                      </div>
                      {METRICS.map((m) =>
                        !report.trackingOn && (m.key === 'opened' || m.key === 'clicked') ? (
                          <div key={m.key} className="min-w-0 rounded-xl border border-dashed border-zc-line bg-ice-50 px-3 py-2 text-center" title="Tracking was switched off for this campaign">
                            <div className="text-[18px] leading-tight font-bold text-ink-400">Off</div>
                            <div className="text-[12.5px] text-zc-muted">{m.label}</div>
                          </div>
                        ) : (
                          <MetricTile key={m.key} label={m.key === 'delivered' || m.key === 'bounced' ? `${m.label}${noBounce}` : m.label} count={m.count(s)} rate={m.rate(report.rates)} mode={mode} color={m.color} />
                        ),
                      )}
                    </div>

                    <div className="mb-4 flex flex-wrap gap-2 border-b border-zc-hairline pb-3" role="tablist" aria-label="Report sections">
                      {TABS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          role="tab"
                          aria-selected={tab === t.id}
                          onClick={() => { setTab(t.id); setPage(1); setQ(''); setSearch('') }}
                          className={`rounded-full px-4 py-1.5 text-[14px] font-semibold transition-colors ${tab === t.id ? 'bg-brand-700 text-white' : 'bg-white text-ink-700 ring-1 ring-hairline hover:bg-ice-100'}`}
                        >
                          {t.label}
                          {t.count && <span className={`tabular ml-1.5 ${tab === t.id ? 'text-white/80' : 'text-ink-400'}`}>{fmtNum(t.count(s))}</span>}
                        </button>
                      ))}
                    </div>

                    {tab === 'overview' ? (
                      <div className="space-y-5">
                        {report.baseUrlProblem && (
                          <Alert tone="warn" title="Open, click and unsubscribe links could not work for this campaign">
                            {sendBlockMessage(report.baseUrlProblem)} If this campaign was sent while that was the case, zero opens and clicks are expected.
                          </Alert>
                        )}
                        {!report.trackingOn && (
                          <Alert tone="warn" title="Open and click tracking was switched off for this campaign">
                            No pixel or tracked links were added, so opens and clicks could never be recorded. Unsubscribe still works.
                          </Alert>
                        )}
                        {report.trackingOn && report.clickableLinks === 0 && (
                          <Alert tone="warn" title="This email has no web link to click">Apart from Unsubscribe, the email has no http or https link, so Clicked cannot rise.</Alert>
                        )}
                        <div className="grid gap-5 lg:grid-cols-2">
                          <div className="rounded-xl border border-zc-hairline p-4">
                            <h3 className="mb-0.5 text-[15px] font-bold text-ink-900">Funnel</h3>
                            <p className="mb-3 text-xs text-zc-muted">Each bar as a share of messages sent. Unique recipients.</p>
                            <Funnel
                              steps={[
                                { label: 'Sent', value: s.sent },
                                { label: 'Delivered', value: s.delivered },
                                ...(report.trackingOn ? [{ label: 'Opened', value: s.opened }, { label: 'Clicked', value: s.clicked }] : []),
                              ]}
                            />
                            <p className="mt-3 text-xs text-zc-muted">
                              Delivery {formatRate(report.rates.delivery)} · open {formatRate(report.rates.open)} · click {formatRate(report.rates.click)} · bounce {formatRate(report.rates.bounce)} · unsubscribe {formatRate(report.rates.unsubscribe)}
                            </p>
                          </div>
                          <div className="rounded-xl border border-zc-hairline p-4">
                            <h3 className="mb-0.5 text-[15px] font-bold text-ink-900">Opens and clicks over time</h3>
                            <p className="mb-3 text-xs text-zc-muted">Hover a column for exact numbers. Mail scanners are left out.</p>
                            {report.trackingOn ? <TimelineChart buckets={report.timeline.buckets} unit={report.timeline.unit} /> : <p className="text-sm text-ink-500">Tracking was off for this campaign.</p>}
                          </div>
                        </div>
                        {report.trackingOn && report.topLinks.length > 0 && <TopLinks links={report.topLinks} />}
                        <div className="rounded-xl border border-zc-hairline p-4 text-sm text-ink-700">
                          <p>
                            <strong>{fmtNum(s.totalOpens)}</strong> total opens by <strong>{fmtNum(s.opened)}</strong> people · <strong>{fmtNum(s.totalClicks)}</strong> total clicks by <strong>{fmtNum(s.clicked)}</strong> people ·{' '}
                            <strong>{fmtNum(s.hardBounced)}</strong> hard and <strong>{fmtNum(s.softBounced)}</strong> soft bounces · <strong>{fmtNum(s.receipts)}</strong> delivery receipts.
                            {(report.ignored.opens > 0 || report.ignored.clicks > 0) && <> {fmtNum(report.ignored.opens)} opens and {fmtNum(report.ignored.clicks)} clicks from mail scanners were left out.</>}
                            {s.failed > 0 && <> {fmtNum(s.failed)} failed to send.</>}
                            {s.skipped > 0 && <> {fmtNum(s.skipped)} skipped before sending.</>}
                          </p>
                        </div>
                        <HowToRead bounceConfigured={bounceConfigured} />
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {tab === 'clicked' && report.trackingOn && report.topLinks.length > 0 && <TopLinks links={report.topLinks} />}
                        {tab === 'bounced' && (
                          <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of bounce">
                            {([['bounced', 'All bounces', s.bounced], ['hard', 'Hard (address does not exist)', s.hardBounced], ['soft', 'Soft (temporary)', s.softBounced]] as const).map(([id, label, n]) => (
                              <button key={id} type="button" aria-pressed={bounceKind === id} onClick={() => { setBounceKind(id); setPage(1) }} className={`rounded-full px-3.5 py-1 text-[13px] font-semibold ${bounceKind === id ? 'bg-red-700 text-white' : 'bg-white text-ink-700 ring-1 ring-hairline hover:bg-ice-100'}`}>
                                {label} <span className={bounceKind === id ? 'text-white/80' : 'text-ink-400'}>{fmtNum(n)}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {(tab === 'opened' || tab === 'clicked' || tab === 'unopened') && !report.trackingOn && (
                          <Alert tone="warn" title="Tracking was off for this campaign">Opens and clicks could not be recorded, so this list can only be empty or incomplete.</Alert>
                        )}
                        <div className="flex flex-wrap items-center gap-3">
                          <SearchBox value={q} onChange={setQ} placeholder="Search email address…" label="Search recipients" />
                          {tableLoading && <Spinner className="text-ink-400" />}
                          <span className="ml-auto text-[13px] text-zc-muted">
                            <strong className="text-ink-900">{fmtNum(total)}</strong> {tabDef.label.toLowerCase()} recipient{total === 1 ? '' : 's'}{search ? ' matching' : ''}
                          </span>
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-zc-hairline">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-zc-hairline bg-ice-50 text-left text-xs tracking-wide text-ink-400 uppercase">
                                <th className="px-3 py-2.5 font-semibold">Email</th>
                                <th className="px-3 py-2.5 font-semibold">Status</th>
                                <th className="px-3 py-2.5 text-right font-semibold">Opens</th>
                                <th className="px-3 py-2.5 text-right font-semibold">Clicks</th>
                                <th className="px-3 py-2.5 font-semibold">Last activity</th>
                                <th className="px-3 py-2.5 font-semibold">Detail</th>
                              </tr>
                            </thead>
                            <tbody>
                              {recipients.map((r) => (
                                <tr key={`${r.rowNumber}-${r.email}`} className="border-b border-zc-hairline last:border-0 hover:bg-ice-50/60">
                                  <td className="px-3 py-2.5 break-all">{r.email}</td>
                                  <td className="px-3 py-2.5"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${BADGE[r.status]}`}>{r.statusLabel}</span></td>
                                  <td className="tabular px-3 py-2.5 text-right">{r.opens}</td>
                                  <td className="tabular px-3 py-2.5 text-right">{r.clicks}</td>
                                  <td className="px-3 py-2.5 whitespace-nowrap text-ink-500">{r.lastActivity ? fmtDateTime(r.lastActivity) : '—'}</td>
                                  <td className="max-w-xs px-3 py-2.5 text-xs text-ink-500">{r.detail}</td>
                                </tr>
                              ))}
                              {!tableLoading && recipients.length === 0 && (
                                <tr><td colSpan={6} className="px-3 py-8 text-center text-ink-400">No recipients in this group{search ? ' match your search' : ''}.</td></tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        {total > 0 && <Pager page={page} pages={pages} total={total} pageSize={PAGE_SIZE} onPage={setPage} noun="recipients" />}
                        <p className="text-xs text-zc-muted">Contains client email addresses. Treat as confidential.</p>
                      </div>
                    )}
                  </>
                )}
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

function TopLinks({ links }: { links: { url: string; clicks: number; people: number }[] }) {
  return (
    <div className="rounded-xl border border-zc-hairline p-4">
      <h3 className="mb-2 text-[15px] font-bold text-ink-900">Most clicked links</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zc-hairline text-left text-xs tracking-wide text-ink-400 uppercase">
              <th className="py-2 font-semibold">Link</th>
              <th className="px-3 py-2 text-right font-semibold">Clicks</th>
              <th className="px-3 py-2 text-right font-semibold">People</th>
            </tr>
          </thead>
          <tbody>
            {links.map((l) => (
              <tr key={l.url} className="border-b border-zc-hairline last:border-0">
                <td className="max-w-[28rem] truncate py-2 text-ink-700" title={l.url}>{l.url}</td>
                <td className="tabular px-3 py-2 text-right">{l.clicks}</td>
                <td className="tabular px-3 py-2 text-right">{l.people}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function CampaignBasedReportsPage() {
  return (
    <Suspense fallback={<p className="flex items-center gap-2 p-6 text-sm text-ink-500"><Spinner /> Loading…</p>}>
      <CampaignReports />
    </Suspense>
  )
}
