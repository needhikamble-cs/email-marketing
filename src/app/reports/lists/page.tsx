'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'

import { C, GroupedBars, Legend, LineChart } from '@/components/charts/Charts'
import { EmptyState, SearchBox } from '@/components/library/kit'
import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { ChoiceList, HowToRead, Kpi, METRICS, ModeToggle, RED, type ValueMode } from '@/components/reports/ReportKit'
import { Alert, DateRangePicker, Spinner, StatusPill, rangeLabel, type DateRangeValue } from '@/components/ui'
import { Caret, ZIcon, ZP } from '@/components/zc/icons'
import { FilterSection, PageHeader, zButtonClass } from '@/components/zc/ui'
import { fmtDate, fmtDateTime, fmtDayShort, fmtNum, fmtPct, istDayKey } from '@/lib/format'
import type { Rates } from '@/lib/reportRates'
import type { CampaignStats } from '@/lib/reports'
import { csvPct, downloadCsv, inDateRange, pctOfSent, sumStats, toCsv, totalRates } from '@/lib/reportsView'

interface CampaignInList {
  id: string
  name: string
  subject: string
  status: string
  sentAt: string
  stats: CampaignStats
  rates: Rates
  /** False when open and click tracking was switched off for this campaign. */
  trackingOn?: boolean
}
interface ListData {
  id: string
  name: string
  description: string
  contactCount: number
  invalidCount: number
  createdAt: string
  campaigns: CampaignInList[]
}
interface Payload {
  bounceConfigured: boolean
  lists: ListData[]
  other: { topics: CampaignInList[]; uploads: CampaignInList[]; removedLists: CampaignInList[] }
}

type Kind = 'list' | 'topics' | 'uploads' | 'removed'
interface Group {
  key: string
  kind: Kind
  name: string
  note: string
  contactCount: number | null
  /** Campaigns inside the date range. */
  campaigns: CampaignInList[]
  lastSent: string | null
  sent: number
  /** Messages from campaigns that had tracking on; Opened and Clicked rates are out of this. */
  trackedSent: number
  delivered: number
  opened: number
  clicked: number
  bounced: number
  unsubscribed: number
}

const KIND_LABEL: Record<Kind, string> = { list: 'Saved lists', topics: 'Sent to topics', uploads: 'Uploaded sheets', removed: 'Lists since deleted' }

type SortKey = 'name' | 'contacts' | 'campaigns' | 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'unsub' | 'last'

function makeGroup(key: string, kind: Kind, name: string, note: string, contactCount: number | null, all: CampaignInList[], range: DateRangeValue): Group {
  const campaigns = all.filter((c) => inDateRange(c.sentAt, range)).sort((a, b) => b.sentAt.localeCompare(a.sentAt))
  const t = sumStats(campaigns)
  return { key, kind, name, note, contactCount, campaigns, lastSent: campaigns[0]?.sentAt ?? null, sent: t.sent, trackedSent: t.trackedSent, delivered: t.delivered, opened: t.opened, clicked: t.clicked, bounced: t.bounced, unsubscribed: t.unsubscribed }
}

const groupRates = (g: Group): Rates => totalRates(g)

/** A campaign with tracking off has no open or click rate, not a rate of zero. */
const fixRates = (c: CampaignInList): CampaignInList => (c.trackingOn === false ? { ...c, rates: { ...c.rates, open: null, click: null } } : c)

export default function ListBasedReportsPage() {
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [range, setRange] = useState<DateRangeValue>({ preset: 'all' })
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<ValueMode>('pct')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'last', dir: 'desc' })
  const [kindOn, setKindOn] = useState(false)
  const [kinds, setKinds] = useState<string[]>([])
  const [activityOn, setActivityOn] = useState(false)
  const [activity, setActivity] = useState<string[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void fetch('/api/reports/lists')
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error)
        const fix = (l: CampaignInList[]) => l.map(fixRates)
        setData({ ...d, lists: d.lists.map((l: ListData) => ({ ...l, campaigns: fix(l.campaigns) })), other: { topics: fix(d.other.topics), uploads: fix(d.other.uploads), removedLists: fix(d.other.removedLists) } })
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the list reports.'))
      .finally(() => setLoading(false))
  }, [])

  const groups = useMemo<Group[]>(() => {
    if (!data) return []
    const out: Group[] = data.lists.map((l) => makeGroup(`list:${l.id}`, 'list', l.name, l.description, l.contactCount, l.campaigns, range))
    if (data.other.topics.length) out.push(makeGroup('topics', 'topics', 'Sent to topics', 'Campaigns that picked recipients by topic', null, data.other.topics, range))
    if (data.other.uploads.length) out.push(makeGroup('uploads', 'uploads', 'Uploaded sheets', 'Campaigns sent to a sheet uploaded for that send', null, data.other.uploads, range))
    if (data.other.removedLists.length) out.push(makeGroup('removed', 'removed', 'Lists since deleted', 'Campaigns sent to a list that no longer exists', null, data.other.removedLists, range))
    return out
  }, [data, range])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = groups.filter((g) => {
      if (kindOn && kinds.length && !kinds.includes(g.kind)) return false
      if (activityOn && activity.length) {
        const sentIn = g.campaigns.length > 0
        if (!(activity.includes('sent') && sentIn) && !(activity.includes('none') && !sentIn)) return false
      }
      if (q && !g.name.toLowerCase().includes(q) && !g.note.toLowerCase().includes(q)) return false
      return true
    })
    const val = (g: Group): number | string => {
      const r = groupRates(g)
      switch (sort.key) {
        case 'name': return g.name.toLowerCase()
        case 'contacts': return g.contactCount ?? -1
        case 'campaigns': return g.campaigns.length
        case 'sent': return g.sent
        case 'delivered': return r.delivery ?? -1
        case 'opened': return r.open ?? -1
        case 'clicked': return r.click ?? -1
        case 'bounced': return r.bounce ?? -1
        case 'unsub': return r.unsubscribe ?? -1
        case 'last': return g.lastSent ?? ''
      }
    }
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b)
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.name.localeCompare(b.name)
    })
  }, [groups, query, kindOn, kinds, activityOn, activity, sort])

  const totals = useMemo(() => sumStats(visible.flatMap((g) => g.campaigns)), [visible])
  const open = visible.find((g) => g.key === openKey) ?? null
  const noBounce = data && !data.bounceConfigured ? '*' : ''
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))
  const activeFilters = (kindOn && kinds.length ? 1 : 0) + (activityOn && activity.length ? 1 : 0)

  const chartGroups = [...visible].filter((g) => g.sent > 0).sort((a, b) => b.sent - a.sent).slice(0, 8)

  function exportSummary() {
    const head = ['List or audience', 'Type', 'Contacts now', 'Campaigns in range', 'Messages sent', 'Delivered', 'Delivered %', 'Opened', 'Opened %', 'Clicked', 'Clicked %', 'Bounced', 'Bounced %', 'Unsubscribed', 'Unsubscribed %', 'Last sent']
    const lines = visible.map((g) => {
      const r = groupRates(g)
      return [g.name, KIND_LABEL[g.kind], g.contactCount ?? '', g.campaigns.length, g.sent, g.delivered, csvPct(r.delivery), g.opened, csvPct(r.open), g.clicked, csvPct(r.click), g.bounced, csvPct(r.bounce), g.unsubscribed, csvPct(r.unsubscribe), g.lastSent ? fmtDateTime(g.lastSent) : '']
    })
    downloadCsv(`Envirocare_List_Reports_${istDayKey(new Date())}.csv`, toCsv(head, lines))
  }
  function exportCampaigns(g: Group) {
    const head = ['Campaign', 'Subject', 'Sent on', 'Status', 'Sent', 'Delivered', 'Delivered %', 'Opened', 'Opened %', 'Clicked', 'Clicked %', 'Bounced', 'Bounced %', 'Unsubscribed', 'Unsubscribed %']
    const lines = g.campaigns.map((c) => [c.name || 'Untitled', c.subject, fmtDateTime(c.sentAt), c.status, c.stats.sent, c.stats.delivered, csvPct(c.rates.delivery), ...(c.trackingOn === false ? ['Tracking off', '', 'Tracking off', ''] : [c.stats.opened, csvPct(c.rates.open), c.stats.clicked, csvPct(c.rates.click)]), c.stats.bounced, csvPct(c.rates.bounce), c.stats.unsubscribed, csvPct(c.rates.unsubscribe)])
    downloadCsv(`Envirocare_${g.name.replace(/[^\w-]+/g, '_')}_campaigns_${istDayKey(new Date())}.csv`, toCsv(head, lines))
  }

  const Th = ({ k, children, right }: { k: SortKey; children: string; right?: boolean }) => (
    <th className={`px-2 py-3 font-semibold ${right ? 'text-right' : ''}`} aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => toggleSort(k)} className={`inline-flex items-center gap-1 uppercase hover:text-ink-900 ${sort.key === k ? 'text-ink-900' : ''}`}>
        {children}
        {sort.key === k && <ZIcon d={sort.dir === 'asc' ? ZP.arrowUp : ZP.arrowDown} size={12} strokeWidth={2.4} />}
      </button>
    </th>
  )

  const actions = (
    <>
      <ModeToggle value={mode} onChange={setMode} />
      <DateRangePicker value={range} onChange={setRange} includeAll className="!w-auto" />
      <Menu align="right" ariaLabel="Export reports" className={zButtonClass('outline', 'pr-3.5')} label={<><ZIcon d={ZP.download} size={15} /> Export Reports <Caret size={9} /></>}>
        {(close) => (
          <>
            <MenuHeading>Download as CSV</MenuHeading>
            <MenuItem disabled={visible.length === 0} onClick={() => { exportSummary(); close() }}>Lists summary ({fmtNum(visible.length)})</MenuItem>
            <MenuItem disabled={!open || open.campaigns.length === 0} onClick={() => { if (open) exportCampaigns(open); close() }}>
              {open ? `Campaigns of “${open.name}” (${fmtNum(open.campaigns.length)})` : 'Campaigns of the opened list (open one first)'}
            </MenuItem>
          </>
        )}
      </Menu>
    </>
  )

  return (
    <div>
      <PageHeader crumbs={[{ label: 'Reports', href: '/reports/sent' }, { label: 'List-based Reports' }]} title="List-based Reports" titleText="List-based Reports" titleSize={20} actions={actions} />

      <div className="flex flex-col lg:min-h-[calc(100vh-130px)] lg:flex-row">
        <button type="button" className="mx-5 mt-3 rounded-lg border border-zc-line px-3 py-2 text-left text-[14px] lg:hidden" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
          Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>
        <aside className={`${showFilters ? 'block' : 'hidden'} w-full shrink-0 border-[#f4f4f4] px-5 pt-[22px] pb-8 lg:block lg:w-[300px] lg:border-r`}>
          <div className="mb-[9px] flex h-5 items-center justify-between">
            <h2 className="text-[16px] tracking-[0.01em] text-zc-muted uppercase">Filter by</h2>
            {activeFilters > 0 && (
              <button type="button" className="text-[13px] text-zc-link hover:underline" onClick={() => { setKindOn(false); setKinds([]); setActivityOn(false); setActivity([]) }}>
                Clear filters
              </button>
            )}
          </div>
          <FilterSection label="Audience type" checked={kindOn} onChange={(on) => { setKindOn(on); if (!on) setKinds([]) }}>
            <ChoiceList label="Audience type" options={(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ id: k, label: KIND_LABEL[k], count: groups.filter((g) => g.kind === k).length }))} value={kinds} onChange={setKinds} />
          </FilterSection>
          <FilterSection label="Activity" checked={activityOn} onChange={(on) => { setActivityOn(on); if (!on) setActivity([]) }}>
            <ChoiceList
              label="Activity in the date range"
              options={[
                { id: 'sent', label: 'Had a campaign sent', count: groups.filter((g) => g.campaigns.length > 0).length },
                { id: 'none', label: 'No campaign sent', count: groups.filter((g) => g.campaigns.length === 0).length },
              ]}
              value={activity}
              onChange={setActivity}
            />
          </FilterSection>
          <p className="mt-6 text-xs leading-relaxed text-zc-muted">Date range: {rangeLabel(range)}. &ldquo;Contacts now&rdquo; is today&rsquo;s size of the list; the other numbers are for campaigns sent in the date range.</p>
        </aside>

        <section className="min-w-0 flex-1 px-5 pt-[19px] pb-10 lg:px-[22px]">
          {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
          {loading ? (
            <p className="flex items-center gap-2 py-10 text-sm text-ink-500"><Spinner /> Loading…</p>
          ) : !data || groups.length === 0 ? (
            <EmptyState icon={ZP.users} title="No lists yet" action={<Link href="/contacts/lists" className={zButtonClass('primary')}>Go to Manage Lists</Link>}>
              Create a contact list, send a campaign to it, and its results appear here.
            </EmptyState>
          ) : (
            <>
              <p className="mb-4 text-[13px] text-ink-500">
                <strong className="text-ink-900">{fmtNum(visible.length)}</strong> audience{visible.length === 1 ? '' : 's'} · {fmtNum(totals.campaigns)} campaign{totals.campaigns === 1 ? '' : 's'} · {rangeLabel(range)}
              </p>

              <div className="mb-5 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 min-[1780px]:grid-cols-6">
                <Kpi label="Sent" value={totals.sent} tone="bg-ice-200 text-teal-600" icon={ZP.mail} />
                <Kpi label={`Delivered${noBounce}`} value={totals.delivered} rate={pctOfSent(totals.delivered, totals.sent)} tone="bg-leaf-100 text-leaf-700" icon={ZP.shield} />
                <Kpi label="Opened" value={totals.opened} rate={pctOfSent(totals.opened, totals.trackedSent)} tone="bg-sky-100 text-sky-700" icon={ZP.eye} />
                <Kpi label="Clicked" value={totals.clicked} rate={pctOfSent(totals.clicked, totals.trackedSent)} tone="bg-violet-100 text-violet-700" icon={ZP.cursor} />
                <Kpi label={`Bounced${noBounce}`} value={totals.bounced} rate={pctOfSent(totals.bounced, totals.sent)} tone="bg-amber-100 text-amber-700" icon={ZP.alert} />
                <Kpi label="Unsubscribed" value={totals.unsubscribed} rate={pctOfSent(totals.unsubscribed, totals.sent)} tone="bg-red-100 text-red-700" icon={ZP.person} />
              </div>

              <div className="mb-5 rounded-xl border border-zc-hairline p-4">
                <h3 className="mb-0.5 text-[15px] font-bold text-ink-900">Rates by list</h3>
                <p className="mb-3 text-xs text-zc-muted">The audiences with the most messages sent (up to 8). Hover a bar for the exact rate.</p>
                {chartGroups.length === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-500">No messages were sent to these audiences in this date range.</p>
                ) : (
                  <>
                    <div className="mb-2"><Legend items={[{ label: 'Open rate', color: C.blue, shape: 'bar' }, { label: 'Click rate', color: C.violet, shape: 'bar' }, { label: 'Bounce rate', color: C.amber, shape: 'bar' }, { label: 'Unsubscribe rate', color: RED, shape: 'bar' }]} /></div>
                    <GroupedBars
                      categories={chartGroups.map((g) => g.name)}
                      series={[
                        { key: 'open', label: 'Open rate', color: C.blue, values: chartGroups.map((g) => { const r = groupRates(g).open; return r == null ? null : r * 100 }) },
                        { key: 'click', label: 'Click rate', color: C.violet, values: chartGroups.map((g) => { const r = groupRates(g).click; return r == null ? null : r * 100 }) },
                        { key: 'bounce', label: 'Bounce rate', color: C.amber, values: chartGroups.map((g) => { const r = groupRates(g).bounce; return r == null ? null : r * 100 }) },
                        { key: 'unsub', label: 'Unsubscribe rate', color: RED, values: chartGroups.map((g) => { const r = groupRates(g).unsubscribe; return r == null ? null : r * 100 }) },
                      ]}
                      format={(n) => `${n.toFixed(n % 1 === 0 ? 0 : 1)}%`}
                      max={100}
                    />
                  </>
                )}
              </div>

              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[16px] font-bold tracking-tight text-ink-900">Lists and audiences</h2>
                <SearchBox value={query} onChange={setQuery} placeholder="Search lists…" label="Search lists" />
              </div>

              {visible.length === 0 ? (
                <EmptyState icon={ZP.search} title="No list matches">Clear the filters or search for something else.</EmptyState>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-zc-hairline">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-zc-hairline bg-ice-50 text-left text-[11px] tracking-wide text-ink-400">
                        <Th k="name">List</Th>
                        <Th k="contacts" right>Contacts</Th>
                        <Th k="campaigns" right>Campaigns</Th>
                        <Th k="sent" right>Sent</Th>
                        <Th k="delivered" right>{`Delivered${noBounce}`}</Th>
                        <Th k="opened" right>Opened</Th>
                        <Th k="clicked" right>Clicked</Th>
                        <Th k="bounced" right>{`Bounced${noBounce}`}</Th>
                        <Th k="unsub" right>Unsub.</Th>
                        <Th k="last">Last sent</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((g) => {
                        const r = groupRates(g)
                        const cell = (n: number, rate: number | null) => (
                          <td className="tabular px-2 py-3 text-right">
                            <div className="font-semibold text-ink-900">{mode === 'pct' ? (rate == null ? '—' : fmtPct(rate * 100)) : fmtNum(n)}</div>
                            <div className="text-xs text-ink-400">{mode === 'pct' ? fmtNum(n) : rate == null ? '—' : fmtPct(rate * 100)}</div>
                          </td>
                        )
                        const isOpen = openKey === g.key
                        return (
                          <tr key={g.key} className={`cursor-pointer border-b border-zc-hairline last:border-0 hover:bg-ice-50/60 ${isOpen ? 'bg-brand-50/50' : ''}`} onClick={() => { setOpenKey(isOpen ? null : g.key); if (!isOpen) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80) }}>
                            <td className="px-2 py-3">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-label={`${isOpen ? 'Hide' : 'Show'} campaigns for ${g.name}`}
                                className="text-left font-semibold text-brand-700 hover:underline"
                                onClick={(e) => { e.stopPropagation(); setOpenKey(isOpen ? null : g.key); if (!isOpen) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80) }}
                              >
                                {g.name}
                              </button>
                              <div className="max-w-[190px] truncate text-xs text-ink-400">{g.kind === 'list' ? g.note || 'Saved list' : g.note}</div>
                            </td>
                            <td className="tabular px-2 py-3 text-right text-ink-700">{g.contactCount == null ? '—' : fmtNum(g.contactCount)}</td>
                            <td className="tabular px-2 py-3 text-right text-ink-700">{fmtNum(g.campaigns.length)}</td>
                            <td className="tabular px-2 py-3 text-right text-ink-700">{fmtNum(g.sent)}</td>
                            {cell(g.delivered, r.delivery)}
                            {cell(g.opened, r.open)}
                            {cell(g.clicked, r.click)}
                            {cell(g.bounced, r.bounce)}
                            {cell(g.unsubscribed, r.unsubscribe)}
                            <td className="px-2 py-3 whitespace-nowrap text-ink-500">{g.lastSent ? fmtDate(g.lastSent) : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* detail for the opened list */}
              <div ref={detailRef} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${open ? 'mt-5 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                <div className="min-h-0 overflow-hidden" inert={!open}>
                  {open && <ListDetail g={open} mode={mode} onClose={() => setOpenKey(null)} onExport={() => exportCampaigns(open)} noBounce={noBounce} />}
                </div>
              </div>

              <div className="mt-5"><HowToRead bounceConfigured={data.bounceConfigured} /></div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function ListDetail({ g, mode, onClose, onExport, noBounce }: { g: Group; mode: ValueMode; onClose: () => void; onExport: () => void; noBounce: string }) {
  const oldest = [...g.campaigns].filter((c) => c.stats.sent > 0).sort((a, b) => a.sentAt.localeCompare(b.sentAt))
  const r = groupRates(g)
  return (
    <div className="rounded-xl border border-brand-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[16px] font-bold text-ink-900">{g.name}</h3>
          <p className="text-xs text-zc-muted">
            {g.contactCount != null && <>{fmtNum(g.contactCount)} contacts now · </>}
            {fmtNum(g.campaigns.length)} campaign{g.campaigns.length === 1 ? '' : 's'} in this date range · {fmtNum(g.sent)} messages sent
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {g.kind === 'list' && g.key.startsWith('list:') && (
            <Link href={`/reports/sent?list=${encodeURIComponent(g.key.slice(5))}`} className={zButtonClass('outline')}>Open in Sent Campaigns</Link>
          )}
          <button type="button" className={zButtonClass('outline')} onClick={onExport} disabled={g.campaigns.length === 0}><ZIcon d={ZP.download} size={15} /> Export campaigns</button>
          <button type="button" className={zButtonClass('ghost')} onClick={onClose}>Close</button>
        </div>
      </div>

      {g.campaigns.length === 0 ? (
        <p className="rounded-lg bg-ice-50 px-4 py-6 text-center text-sm text-ink-500">No campaign was sent to this audience in the chosen date range.</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2.5 min-[560px]:grid-cols-5">
            {METRICS.map((m) => {
              const rate = m.key === 'delivered' ? r.delivery : m.key === 'opened' ? r.open : m.key === 'clicked' ? r.click : m.key === 'bounced' ? r.bounce : r.unsubscribe
              const n = m.key === 'delivered' ? g.delivered : m.key === 'opened' ? g.opened : m.key === 'clicked' ? g.clicked : m.key === 'bounced' ? g.bounced : g.unsubscribed
              return (
                <div key={m.key} className="rounded-xl border border-zc-hairline px-3 py-2 text-center" title={`${m.label}: ${fmtNum(n)} of ${fmtNum(m.key === 'opened' || m.key === 'clicked' ? g.trackedSent : g.sent)} ${m.key === 'opened' || m.key === 'clicked' ? 'sent with tracking on' : 'sent'}`}>
                  <div className="tabular text-[18px] leading-tight font-bold text-ink-900">{mode === 'pct' ? (rate == null ? '—' : fmtPct(rate * 100)) : fmtNum(n)}</div>
                  <div className="text-[12.5px] text-zc-muted">{m.key === 'delivered' || m.key === 'bounced' ? `${m.label}${noBounce}` : m.label}</div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--color-ice-100)]" aria-hidden><div className="h-full rounded-full" style={{ width: `${rate == null ? 0 : Math.min(100, rate * 100)}%`, background: m.color }} /></div>
                </div>
              )
            })}
          </div>

          <div className="mb-4">
            <p className="mb-2 text-[13px] font-semibold text-ink-900">Campaign results over time</p>
            <LineChart
              labels={oldest.map((c) => fmtDayShort(istDayKey(new Date(c.sentAt))))}
              tooltipLabels={oldest.map((c) => `${c.name || 'Untitled'} · ${fmtDate(c.sentAt)}`)}
              series={[
                { key: 'open', label: 'Open rate', color: C.blue, values: oldest.map((c) => (c.rates.open == null ? null : c.rates.open * 100)) },
                { key: 'click', label: 'Click rate', color: C.violet, values: oldest.map((c) => (c.rates.click == null ? null : c.rates.click * 100)) },
                { key: 'bounce', label: 'Bounce rate', color: C.amber, values: oldest.map((c) => (c.rates.bounce == null ? null : c.rates.bounce * 100)) },
                { key: 'unsub', label: 'Unsubscribe rate', color: RED, values: oldest.map((c) => (c.rates.unsubscribe == null ? null : c.rates.unsubscribe * 100)) },
              ]}
              format={(n) => `${n.toFixed(1)}%`}
              axisFormat={(n) => `${Math.round(n)}%`}
              max={100}
              emptyText="No messages were sent."
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-zc-hairline">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zc-hairline bg-ice-50 text-left text-xs tracking-wide text-ink-400 uppercase">
                  <th className="px-3 py-2.5 font-semibold">Campaign</th>
                  <th className="px-3 py-2.5 font-semibold">Sent on</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Sent</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Delivered</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Opened</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Clicked</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Bounced</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unsub.</th>
                </tr>
              </thead>
              <tbody>
                {g.campaigns.map((c) => {
                  const cell = (n: number, rate: number | null, off = false) => (
                    <td className="tabular px-3 py-2.5 text-right">
                      {off ? <span className="text-ink-400" title="Open and click tracking was switched off for this campaign">Off</span> : <span className="font-semibold text-ink-900">{mode === 'pct' ? (rate == null ? '—' : fmtPct(rate * 100)) : fmtNum(n)}</span>}
                    </td>
                  )
                  return (
                    <tr key={c.id} className="border-b border-zc-hairline last:border-0 hover:bg-ice-50/60">
                      <td className="px-3 py-2.5">
                        <Link href={`/reports/${c.id}`} className="font-semibold text-brand-700 hover:underline">{c.name || 'Untitled'}</Link>
                        <span className="ml-2 align-middle"><StatusPill status={c.status} /></span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink-500">{fmtDate(c.sentAt)}</td>
                      <td className="tabular px-3 py-2.5 text-right">{fmtNum(c.stats.sent)}</td>
                      {cell(c.stats.delivered, c.rates.delivery)}
                      {cell(c.stats.opened, c.rates.open, c.trackingOn === false)}
                      {cell(c.stats.clicked, c.rates.click, c.trackingOn === false)}
                      {cell(c.stats.bounced, c.rates.bounce)}
                      {cell(c.stats.unsubscribed, c.rates.unsubscribe)}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
