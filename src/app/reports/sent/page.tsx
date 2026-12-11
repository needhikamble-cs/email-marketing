'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState } from 'react'

import { C, HBars, LineChart } from '@/components/charts/Charts'
import { EmptyState, SearchBox, ViewToggle, useViewMode } from '@/components/library/kit'
import { CompareDialog, ChoiceList, HowToRead, Kpi, METRICS, MetricGrid, MetricTile, ModeToggle, OffTile, RED, sentAtOf, type CampaignRow, type ValueMode } from '@/components/reports/ReportKit'
import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { Alert, DateRangePicker, Spinner, StatusPill, type DateRangeValue, rangeLabel } from '@/components/ui'
import { Caret, ZIcon, ZP } from '@/components/zc/icons'
import { FilterSection, Pager, PageHeader, ZButton, zButtonClass } from '@/components/zc/ui'
import { fmtDate, fmtDateTime, fmtDayShort, fmtNum, istDayKey } from '@/lib/format'
import { csvPct, downloadCsv, inDateRange, pctOfSent, sumStats, toCsv } from '@/lib/reportsView'

const MAX_COMPARE = 6

type ViewId = 'all' | 'ok' | 'trouble' | 'bounces' | 'unsubs'
const VIEWS: { id: ViewId; label: string; test: (c: CampaignRow) => boolean }[] = [
  { id: 'all', label: 'All campaigns', test: () => true },
  { id: 'ok', label: 'Sent successfully', test: (c) => c.status === 'sent' },
  { id: 'trouble', label: 'Stopped or failed', test: (c) => ['stopped', 'failed', 'interrupted'].includes(c.status) },
  { id: 'bounces', label: 'With bounces', test: (c) => c.stats.bounced > 0 },
  { id: 'unsubs', label: 'With unsubscribes', test: (c) => c.stats.unsubscribed > 0 },
]

const SORTS = [
  { id: 'recent', label: 'Recently sent' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'name', label: 'Name (A to Z)' },
  { id: 'open', label: 'Highest open rate' },
  { id: 'click', label: 'Highest click rate' },
  { id: 'sent', label: 'Most messages sent' },
  { id: 'bounce', label: 'Highest bounce rate' },
  { id: 'unsub', label: 'Highest unsubscribe rate' },
] as const
type SortId = (typeof SORTS)[number]['id']

const ENGAGEMENT = [
  { id: 'open50', label: 'Opened by 50% or more', test: (c: CampaignRow) => (c.rates.open ?? 0) >= 0.5 },
  { id: 'noclick', label: 'No clicks recorded', test: (c: CampaignRow) => c.trackingOn !== false && c.stats.sent > 0 && c.stats.clicked === 0 },
  { id: 'bounce', label: 'Has bounces', test: (c: CampaignRow) => c.stats.bounced > 0 },
  { id: 'unsub', label: 'Has unsubscribes', test: (c: CampaignRow) => c.stats.unsubscribed > 0 },
  { id: 'trackoff', label: 'Tracking was off', test: (c: CampaignRow) => c.trackingOn === false },
]

const STATUS_LABEL: Record<string, string> = { sent: 'Sent', sending: 'Sending', stopped: 'Stopped', failed: 'Failed', interrupted: 'Interrupted' }

/** The id used by the Audience filter for one campaign. */
function audienceKey(c: CampaignRow): string {
  const a = c.audience
  if (a?.kind === 'list' && a.listId) return `list:${a.listId}`
  if (a?.kind === 'topics') return 'topics'
  if (a?.kind === 'removed-list') return 'removed'
  return 'upload'
}
function audienceText(c: CampaignRow): string {
  const a = c.audience
  if (a?.kind === 'list') return `List: ${a.listName}`
  if (a?.kind === 'topics') return a.topics?.length ? `Topics: ${a.topics.join(', ')}` : 'Topics'
  if (a?.kind === 'removed-list') return 'A list that was deleted'
  return 'Uploaded sheet'
}

function SentReports() {
  const params = useSearchParams()
  const [rows, setRows] = useState<CampaignRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [bounceConfigured, setBounceConfigured] = useState(true)

  const [range, setRange] = useState<DateRangeValue>({ preset: 'all' })
  const [view, setView] = useState<ViewId>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortId>('recent')
  const [mode, setMode] = useState<ValueMode>('pct')
  const [layout, setLayout] = useViewMode('reports-sent', 'list')
  const [statusSel, setStatusSel] = useState<string[]>([])
  const [audienceSel, setAudienceSel] = useState<string[]>(() => (params.get('list') ? [`list:${params.get('list')}`] : []))
  const [engagementSel, setEngagementSel] = useState<string[]>([])
  const [statusOn, setStatusOn] = useState(false)
  const [audienceOn, setAudienceOn] = useState(() => Boolean(params.get('list')))
  const [engagementOn, setEngagementOn] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [insights, setInsights] = useState(true)
  const [picked, setPicked] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)

  useEffect(() => {
    void fetch('/api/reports')
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error)
        setRows(((d.campaigns ?? []) as CampaignRow[]).map((c) => (c.trackingOn === false ? { ...c, rates: { ...c.rates, open: null, click: null } } : c)))
        setBounceConfigured(d.bounceConfigured !== false)
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the reports.'))
      .finally(() => setLoading(false))
  }, [])

  const inRange = useMemo(() => rows.filter((c) => inDateRange(sentAtOf(c), range)), [rows, range])

  // Choices for the filter panel, with how many campaigns each would match (inside the date range).
  const statusOptions = useMemo(
    () => Object.keys(STATUS_LABEL).map((id) => ({ id, label: STATUS_LABEL[id], count: inRange.filter((c) => c.status === id).length })).filter((o) => o.count > 0),
    [inRange],
  )
  const audienceOptions = useMemo(() => {
    const m = new Map<string, { id: string; label: string; count: number }>()
    for (const c of inRange) {
      const id = audienceKey(c)
      const label = id.startsWith('list:') ? `List: ${c.audience?.listName}` : id === 'topics' ? 'Topics' : id === 'removed' ? 'A list that was deleted' : 'Uploaded sheet'
      m.set(id, { id, label, count: (m.get(id)?.count ?? 0) + 1 })
    }
    return [...m.values()].sort((a, b) => a.label.localeCompare(b.label))
  }, [inRange])

  const activeFilters = (statusOn && statusSel.length ? 1 : 0) + (audienceOn && audienceSel.length ? 1 : 0) + (engagementOn && engagementSel.length ? 1 : 0)
  const clearFilters = () => {
    setStatusOn(false); setStatusSel([]); setAudienceOn(false); setAudienceSel([]); setEngagementOn(false); setEngagementSel([])
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const viewTest = VIEWS.find((v) => v.id === view)?.test ?? (() => true)
    const list = inRange.filter((c) => {
      if (!viewTest(c)) return false
      if (statusOn && statusSel.length && !statusSel.includes(c.status)) return false
      if (audienceOn && audienceSel.length && !audienceSel.includes(audienceKey(c))) return false
      if (engagementOn && engagementSel.length && !engagementSel.some((id) => ENGAGEMENT.find((e) => e.id === id)?.test(c))) return false
      if (q && !(c.name || '').toLowerCase().includes(q) && !c.subject.toLowerCase().includes(q)) return false
      return true
    })
    const num = (r: number | null) => r ?? -1
    const by: Record<SortId, (a: CampaignRow, b: CampaignRow) => number> = {
      recent: (a, b) => sentAtOf(b).localeCompare(sentAtOf(a)),
      oldest: (a, b) => sentAtOf(a).localeCompare(sentAtOf(b)),
      name: (a, b) => (a.name || '').localeCompare(b.name || '', 'en', { sensitivity: 'base' }),
      open: (a, b) => num(b.rates.open) - num(a.rates.open),
      click: (a, b) => num(b.rates.click) - num(a.rates.click),
      sent: (a, b) => b.stats.sent - a.stats.sent,
      bounce: (a, b) => num(b.rates.bounce) - num(a.rates.bounce),
      unsub: (a, b) => num(b.rates.unsubscribe) - num(a.rates.unsubscribe),
    }
    return [...list].sort(by[sort])
  }, [inRange, view, statusOn, statusSel, audienceOn, audienceSel, engagementOn, engagementSel, query, sort])

  // Back to the first page whenever what is shown changes.
  useEffect(() => setPage(1), [view, statusSel, audienceSel, engagementSel, statusOn, audienceOn, engagementOn, query, sort, range, pageSize])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize)
  const totals = useMemo(() => sumStats(filtered), [filtered])
  const trackedOff = totals.trackedSent < totals.sent
  const withData = useMemo(() => [...filtered].filter((c) => c.stats.sent > 0).sort((a, b) => sentAtOf(a).localeCompare(sentAtOf(b))), [filtered])
  const pickedRows = picked.map((id) => rows.find((c) => c.id === id)).filter((c): c is CampaignRow => !!c)
  const allSelected = filtered.length > 0 && filtered.every((c) => picked.includes(c.id))
  const canCompare = pickedRows.length >= 2 && pickedRows.length <= MAX_COMPARE
  const noBounce = bounceConfigured ? '' : '*'
  const pct = (n: number) => pctOfSent(n, totals.sent)
  const pctTracked = (n: number) => pctOfSent(n, totals.trackedSent)

  function exportCsv(list: CampaignRow[], label: string) {
    const head = ['Campaign', 'Subject', 'Audience', 'Sent on', 'Status', 'Sent', 'Delivered', 'Delivered %', 'Opened', 'Opened %', 'Clicked', 'Clicked %', 'Unopened', 'Bounced', 'Bounced %', 'Unsubscribed', 'Unsubscribed %', 'Failed to send']
    const lines = list.map((c) => {
      const s = c.stats
      return [c.name || 'Untitled', c.subject, audienceText(c), fmtDateTime(sentAtOf(c)), c.status, s.sent, s.delivered, csvPct(c.rates.delivery), ...(c.trackingOn === false ? ['Tracking off', '', 'Tracking off', '', 'Tracking off'] : [s.opened, csvPct(c.rates.open), s.clicked, csvPct(c.rates.click), s.unopened]), s.bounced, csvPct(c.rates.bounce), s.unsubscribed, csvPct(c.rates.unsubscribe), s.failed]
    })
    downloadCsv(`Envirocare_Sent_Campaigns_${label}_${istDayKey(new Date())}.csv`, toCsv(head, lines))
  }

  const viewDef = VIEWS.find((v) => v.id === view)!
  const title = (
    <Menu ariaLabel="Choose which campaigns to show" className="flex items-center gap-2 text-zc-title" label={<>{viewDef.label}<Caret size={9} /></>}>
      {(close) => (
        <>
          <MenuHeading>Show</MenuHeading>
          {VIEWS.map((v) => (
            <MenuItem key={v.id} onClick={() => { setView(v.id); close() }}>
              {view === v.id ? '✓ ' : ''}{v.label}
            </MenuItem>
          ))}
        </>
      )}
    </Menu>
  )

  const actions = (
    <>
      <ModeToggle value={mode} onChange={setMode} />
      <ViewToggle value={layout} onChange={setLayout} />
      <DateRangePicker value={range} onChange={setRange} includeAll className="!w-auto" />
      <Menu
        align="right"
        ariaLabel="Export reports"
        className={zButtonClass('outline', 'pr-3.5')}
        label={<><ZIcon d={ZP.download} size={15} /> Export Reports <Caret size={9} /></>}
      >
        {(close) => (
          <>
            <MenuHeading>Download as CSV</MenuHeading>
            <MenuItem disabled={filtered.length === 0} onClick={() => { exportCsv(filtered, 'filtered'); close() }}>
              All shown campaigns ({fmtNum(filtered.length)})
            </MenuItem>
            <MenuItem disabled={pickedRows.length === 0} onClick={() => { exportCsv(pickedRows, 'selected'); close() }}>
              Only the ticked campaigns ({fmtNum(pickedRows.length)})
            </MenuItem>
          </>
        )}
      </Menu>
      <ZButton
        onClick={() => setComparing(true)}
        disabled={!canCompare}
        title={canCompare ? 'Compare the ticked campaigns' : pickedRows.length > MAX_COMPARE ? `Tick at most ${MAX_COMPARE} campaigns to compare` : 'Tick 2 to 6 campaigns in the list to compare them'}
      >
        <ZIcon d={ZP.layers} size={15} /> Compare Campaigns{pickedRows.length > 0 ? ` (${pickedRows.length})` : ''}
      </ZButton>
    </>
  )

  return (
    <div>
      <PageHeader crumbs={[{ label: 'Reports', href: '/reports/sent' }, { label: 'Sent Campaigns' }]} title={title} titleText="Sent Campaigns" titleSize={20} actions={actions} />

      <div className="flex flex-col lg:min-h-[calc(100vh-130px)] lg:flex-row">
        <button type="button" className="mx-5 mt-3 rounded-lg border border-zc-line px-3 py-2 text-left text-[14px] lg:hidden" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
          Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>
        <aside className={`${showFilters ? 'block' : 'hidden'} w-full shrink-0 border-[#f4f4f4] px-5 pt-[22px] pb-8 lg:block lg:w-[300px] lg:border-r`}>
          <div className="mb-[9px] flex h-5 items-center justify-between">
            <h2 className="text-[16px] tracking-[0.01em] text-zc-muted uppercase">Filter by</h2>
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="text-[13px] text-zc-link hover:underline">
                Clear filters
              </button>
            )}
          </div>
          <FilterSection label="Status" checked={statusOn} onChange={(on) => { setStatusOn(on); if (!on) setStatusSel([]) }}>
            <ChoiceList label="Campaign status" options={statusOptions} value={statusSel} onChange={setStatusSel} />
          </FilterSection>
          <FilterSection label="Sent to" checked={audienceOn} onChange={(on) => { setAudienceOn(on); if (!on) setAudienceSel([]) }}>
            <ChoiceList label="Who it was sent to" options={audienceOptions} value={audienceSel} onChange={setAudienceSel} />
          </FilterSection>
          <FilterSection label="Results" checked={engagementOn} onChange={(on) => { setEngagementOn(on); if (!on) setEngagementSel([]) }}>
            <ChoiceList label="Results" options={ENGAGEMENT.map((e) => ({ id: e.id, label: e.label, count: inRange.filter(e.test).length }))} value={engagementSel} onChange={setEngagementSel} />
          </FilterSection>
          <p className="mt-6 text-xs leading-relaxed text-zc-muted">Date range: {rangeLabel(range)}. Change it with the date button above.</p>
        </aside>

        <section className="min-w-0 flex-1 px-5 pt-[19px] pb-10 lg:px-[22px]">
          {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
          {!loading && !bounceConfigured && rows.length > 0 && (
            <div className="mb-4">
              <Alert tone="warn" title="Bounces are not being collected yet">
                &ldquo;Delivered&rdquo; means the mail server accepted the email. Because the bounce reader is not set up, emails that fail afterwards are not taken out of Delivered, and
                &ldquo;Bounced&rdquo; stays at zero whatever happened. Ask IT for the Microsoft Graph settings (README, &ldquo;Bounces and delivery receipts&rdquo;).
              </Alert>
            </div>
          )}

          {loading ? (
            <p className="flex items-center gap-2 py-10 text-sm text-ink-500"><Spinner /> Loading…</p>
          ) : rows.length === 0 ? (
            <EmptyState icon={ZP.reports} title="Nothing has been sent yet">Reports appear after the first campaign goes out.</EmptyState>
          ) : (
            <>
              {/* insights: totals and charts for whatever the filters leave */}
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-[13px] text-ink-500">
                  <strong className="text-ink-900">{fmtNum(filtered.length)}</strong> campaign{filtered.length === 1 ? '' : 's'} · {rangeLabel(range)}
                  {activeFilters > 0 || view !== 'all' || query ? ' · filtered' : ''}
                </p>
                <button type="button" aria-expanded={insights} onClick={() => setInsights((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold text-zc-link hover:bg-zc-hover">
                  {insights ? 'Hide' : 'Show'} charts <ZIcon d={ZP.chevronDown} size={14} className={`transition-transform ${insights ? 'rotate-180' : ''}`} />
                </button>
              </div>

              <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${insights ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                <div className="min-h-0 overflow-hidden" inert={!insights}>
                  <div className="space-y-4 pb-5">
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 min-[1780px]:grid-cols-6">
                      <Kpi label="Sent" value={totals.sent} tone="bg-ice-200 text-teal-600" icon={ZP.mail} note="Accepted by the recipient's mail server" />
                      <Kpi label={`Delivered${noBounce}`} value={totals.delivered} rate={pct(totals.delivered)} tone="bg-leaf-100 text-leaf-700" icon={ZP.shield} />
                      <Kpi label="Opened" value={totals.opened} rate={pctTracked(totals.opened)} tone="bg-sky-100 text-sky-700" icon={ZP.eye} />
                      <Kpi label="Clicked" value={totals.clicked} rate={pctTracked(totals.clicked)} tone="bg-violet-100 text-violet-700" icon={ZP.cursor} />
                      <Kpi label={`Bounced${noBounce}`} value={totals.bounced} rate={pct(totals.bounced)} tone="bg-amber-100 text-amber-700" icon={ZP.alert} />
                      <Kpi label="Unsubscribed" value={totals.unsubscribed} rate={pct(totals.unsubscribed)} tone="bg-red-100 text-red-700" icon={ZP.person} />
                    </div>
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                      <div className="rounded-xl border border-zc-hairline p-4">
                        <h3 className="mb-0.5 text-[15px] font-bold text-ink-900">Performance by campaign</h3>
                        <p className="mb-3 text-xs text-zc-muted">Each point is one campaign, oldest to newest. Hover to read the exact rates.</p>
                        <LineChart
                          labels={withData.map((c) => fmtDayShort(istDayKey(new Date(sentAtOf(c)))))}
                          tooltipLabels={withData.map((c) => `${c.name || 'Untitled'} · ${fmtDate(sentAtOf(c))}`)}
                          series={[
                            { key: 'open', label: 'Open rate', color: C.blue, values: withData.map((c) => (c.rates.open == null ? null : c.rates.open * 100)) },
                            { key: 'click', label: 'Click rate', color: C.violet, values: withData.map((c) => (c.rates.click == null ? null : c.rates.click * 100)) },
                            { key: 'bounce', label: 'Bounce rate', color: C.amber, values: withData.map((c) => (c.rates.bounce == null ? null : c.rates.bounce * 100)) },
                            { key: 'unsub', label: 'Unsubscribe rate', color: RED, values: withData.map((c) => (c.rates.unsubscribe == null ? null : c.rates.unsubscribe * 100)) },
                          ]}
                          format={(n) => `${n.toFixed(1)}%`}
                          axisFormat={(n) => `${Math.round(n)}%`}
                          max={100}
                          emptyText="No campaigns with sent messages match."
                        />
                      </div>
                      <div className="rounded-xl border border-zc-hairline p-4">
                        <h3 className="mb-0.5 text-[15px] font-bold text-ink-900">Engagement</h3>
                        <p className="mb-3 text-xs text-zc-muted">Of all messages sent in the campaigns shown.</p>
                        {totals.sent === 0 ? (
                          <p className="py-8 text-center text-sm text-ink-500">Nothing sent.</p>
                        ) : (
                          <div className="space-y-4">
                            <HBars total={totals.sent} items={[{ label: 'Delivered', value: totals.delivered, color: C.green }]} />
                            {totals.trackedSent > 0 && (
                              <HBars
                                total={totals.trackedSent}
                                items={[
                                  { label: 'Opened', value: totals.opened, color: C.blue },
                                  { label: 'Clicked', value: totals.clicked, color: C.violet },
                                  { label: 'Unopened', value: totals.unopened, color: C.amber },
                                ]}
                              />
                            )}
                            {trackedOff && (
                              <p className="text-xs text-zc-muted">
                                {totals.trackedSent === 0
                                  ? 'Open and click tracking was off for every campaign shown, so there is nothing to report for Opened and Clicked.'
                                  : `Opened, Clicked and Unopened are out of the ${fmtNum(totals.trackedSent)} messages that had tracking on.`}
                              </p>
                            )}
                          </div>
                        )}
                        {totals.failed > 0 && <p className="mt-4 text-xs text-amber-700">{fmtNum(totals.failed)} message{totals.failed === 1 ? '' : 's'} could not be sent and are not counted.</p>}
                      </div>
                    </div>
                    <HowToRead bounceConfigured={bounceConfigured} />
                  </div>
                </div>
              </div>

              {/* toolbar */}
              <div className="mb-3 flex min-h-9 flex-wrap items-center gap-x-5 gap-y-2 border-y border-zc-hairline py-2">
                <label className="flex cursor-pointer items-center gap-2.5 text-[14px] font-semibold text-ink-900">
                  <input
                    type="checkbox"
                    className="zc-check"
                    aria-label="Select all shown campaigns"
                    checked={allSelected}
                    onChange={() => setPicked(allSelected ? [] : filtered.map((c) => c.id))}
                  />
                  Select All
                </label>
                {pickedRows.length > 0 && (
                  <span className="flex items-center gap-2 text-[14px]">
                    <strong>{pickedRows.length} selected</strong>
                    <button type="button" className="text-zc-link hover:underline" onClick={() => setPicked([])}>Clear</button>
                  </span>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <SearchBox value={query} onChange={setQuery} placeholder="Search name or subject…" label="Search campaigns" />
                  <label className="flex items-center gap-2 text-[14px] text-zc-text-2">
                    <span className="hidden sm:inline">Sort by:</span>
                    <select className="h-10 rounded-xl border border-hairline bg-white px-3 text-[13.5px] font-semibold text-ink-900" value={sort} onChange={(e) => setSort(e.target.value as SortId)} aria-label="Sort campaigns">
                      {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {filtered.length === 0 ? (
                <EmptyState icon={ZP.search} title="No campaigns match">Try a wider date range, clear the filters, or search for something else.</EmptyState>
              ) : (
                <ul className={layout === 'grid' ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,36rem),1fr))] gap-4' : ''}>
                  {shown.map((c) => {
                    const s = c.stats
                    const off = c.trackingOn === false
                    const checked = picked.includes(c.id)
                    const tiles = METRICS.map((m) => {
                      const trackedOff = off && (m.key === 'opened' || m.key === 'clicked')
                      return trackedOff ? (
                        <OffTile key={m.key} label={m.label} />
                      ) : (
                        <MetricTile key={m.key} label={m.label === 'Delivered' || m.label === 'Bounced' ? `${m.label}${noBounce}` : m.label} count={m.count(s)} rate={m.rate(c.rates)} mode={mode} color={m.color} />
                      )
                    })
                    const head = (
                      <div className="min-w-0">
                        <Link href={`/reports/${c.id}`} className="line-clamp-2 text-[16px] leading-snug font-semibold [overflow-wrap:anywhere] text-brand-700 hover:underline" title={c.name}>
                          {c.name || 'Untitled'}
                        </Link>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-zc-muted">
                          <StatusPill status={c.status} />
                          <span className="whitespace-nowrap">Sent {fmtDateTime(sentAtOf(c))}</span>
                        </p>
                        {c.subject && <p className="mt-1 line-clamp-2 text-[13px] leading-snug [overflow-wrap:anywhere] text-zc-text-2" title={c.subject}>Subject: {c.subject}</p>}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zc-muted">
                          <span className="max-w-full truncate rounded-full bg-ice-100 px-2 py-0.5 font-semibold text-ink-700" title={audienceText(c)}>{audienceText(c)}</span>
                          <span className="tabular">{fmtNum(s.sent)} sent{s.failed ? ` · ${fmtNum(s.failed)} failed` : ''}{s.skipped ? ` · ${fmtNum(s.skipped)} skipped` : ''}</span>
                          {s.attempted === 0 && <span>no tracking data</span>}
                        </p>
                      </div>
                    )
                    const check = (
                      <input type="checkbox" className="zc-check shrink-0" aria-label={`Select ${c.name || 'Untitled'}`} checked={checked} onChange={() => setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))} />
                    )
                    const mailIcon = (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600" aria-hidden>
                        <ZIcon d={ZP.mail} size={22} strokeWidth={1.6} />
                      </span>
                    )
                    return layout === 'grid' ? (
                      <li key={c.id} className={`card flex min-w-0 flex-col gap-3 p-4 ${checked ? 'ring-2 ring-brand-600' : ''}`}>
                        <div className="flex items-start gap-3">
                          {check}
                          {mailIcon}
                          {head}
                        </div>
                        <MetricGrid>{tiles}</MetricGrid>
                      </li>
                    ) : (
                      <li key={c.id} className={`flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-zc-hairline px-2 py-4 transition-colors hover:bg-ice-50/60 ${checked ? 'bg-brand-50/50' : ''}`}>
                        <div className="flex min-w-0 flex-[1_1_300px] items-start gap-3 self-start">
                          {check}
                          {mailIcon}
                          {head}
                        </div>
                        <div className="min-w-0 flex-[2_1_520px]"><MetricGrid>{tiles}</MetricGrid></div>
                      </li>
                    )
                  })}
                </ul>
              )}

              {filtered.length > 0 && (
                <Pager page={page} pages={pages} total={filtered.length} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize} noun="campaigns" />
              )}
            </>
          )}
        </section>
      </div>

      {comparing && canCompare && <CompareDialog rows={pickedRows} onClose={() => setComparing(false)} />}
    </div>
  )
}

export default function SentCampaignsPage() {
  return (
    <Suspense fallback={<p className="flex items-center gap-2 p-6 text-sm text-ink-500"><Spinner /> Loading…</p>}>
      <SentReports />
    </Suspense>
  )
}
