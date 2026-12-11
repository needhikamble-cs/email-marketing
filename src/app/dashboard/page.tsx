'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState, type ReactNode } from 'react'

import { HillTreeArt, SeedlingArt } from '@/components/brand/Art'
import { BrandEmblem } from '@/components/brand/Logo'
import { WelcomeVideo } from '@/components/brand/WelcomeVideo'
import { C, HBars, LineChart, MiniBars, Ring, Sparkline } from '@/components/charts/Charts'
import { InsightsAssistant } from '@/components/dashboard/InsightsAssistant'
import { CountUp } from '@/components/Motion'
import { Alert, Card, DateRangePicker, Spinner, StatusPill, rangeLabel, rangeQuery, type DateRangeValue } from '@/components/ui'
import { firstNameOf } from '@/components/UserMenu'
import { ZIcon, ZP } from '@/components/zc/icons'
import type { DashboardData, Kpi } from '@/lib/dashboard'
import { fmtDayKey, fmtDayShort, fmtNum, fmtPct, timeAgo } from '@/lib/format'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** Change against the period just before. Counts show %, rates show percentage points. */
function Delta({ cur, prev, kind, goodWhen = 'up', empty, noPrev }: { cur: number; prev: number; kind: 'pct' | 'pp'; goodWhen?: 'up' | 'down'; empty?: boolean; noPrev?: boolean }) {
  if (empty) return <span className="text-xs text-ink-400">No sends in this period</span>
  if (noPrev) return <span className="text-xs text-ink-400">No earlier period to compare</span>
  const diff = cur - prev
  if (kind === 'pct' && prev === 0) {
    return cur > 0 ? <span className="text-xs font-semibold text-brand-600">New this period</span> : <span className="text-xs text-ink-400">No change</span>
  }
  if (Math.abs(diff) < 0.05) return <span className="text-xs text-ink-400">No change</span>
  const up = diff > 0
  const good = goodWhen === 'up' ? up : !up
  const val = kind === 'pct' ? Math.abs((diff / prev) * 100) : Math.abs(diff)
  return (
    <span className={`inline-flex items-center gap-1 text-[13px] font-bold ${good ? 'text-brand-600' : 'text-red-600'}`}>
      <ZIcon d={up ? ZP.arrowUp : ZP.arrowDown} size={13} strokeWidth={2.4} />
      {val.toFixed(1)}
      {kind === 'pct' ? '%' : ' pts'}
      <span className="sr-only"> compared with the previous period</span>
    </span>
  )
}

function KpiCard({
  label,
  value,
  icon,
  tint,
  kpi,
  delta,
  color,
}: {
  label: string
  value: ReactNode
  icon: string
  tint: string
  kpi: Kpi
  delta: ReactNode
  color: string
}) {
  return (
    <div className="card lift flex min-w-0 flex-col justify-between gap-3 p-4">
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tint}`}>
          <ZIcon d={icon} size={22} strokeWidth={1.7} />
        </span>
        <p className="text-[13px] font-semibold text-ink-500">{label}</p>
      </div>
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="tabular text-[28px] leading-none font-extrabold tracking-tight text-ink-900">{value}</p>
          <div className="mt-1.5">{delta}</div>
        </div>
        <Sparkline values={kpi.spark} color={color} />
      </div>
    </div>
  )
}

const ACTIVITY_ICON: Record<string, { d: string; cls: string }> = {
  campaign: { d: ZP.mail, cls: 'bg-ice-200 text-teal-600' },
  template: { d: ZP.library, cls: 'bg-violet-100 text-violet-700' },
  list: { d: ZP.users, cls: 'bg-leaf-100 text-leaf-700' },
  unsubscribe: { d: ZP.person, cls: 'bg-amber-100 text-amber-700' },
  bounce: { d: ZP.alert, cls: 'bg-red-100 text-red-700' },
}

const QUICK: { href: string; label: string; icon: string }[] = [
  { href: '/campaigns/new', label: 'Create Campaign', icon: ZP.mail },
  { href: '/contacts/lists', label: 'Manage Lists', icon: ZP.users },
  { href: '/contacts/topics', label: 'Manage Topics', icon: ZP.tag },
  { href: '/reports', label: 'View Reports', icon: ZP.reports },
  { href: '/templates', label: 'Templates', icon: ZP.library },
  { href: '/contacts?import=1', label: 'Import Contacts', icon: ZP.upload },
]

export default function DashboardPage() {
  const [range, setRange] = useState<DateRangeValue>({ preset: '30' })
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [updated, setUpdated] = useState<Date | null>(null)

  const load = useCallback(async (r: DateRangeValue, quiet = false) => {
    if (!quiet) setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/dashboard?${rangeQuery(r)}`)
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? 'Could not load the dashboard.')
      setData(d)
      setUpdated(new Date())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the dashboard.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(range)
    const t = window.setInterval(() => void load(range, true), 90_000)
    return () => window.clearInterval(t)
  }, [range, load])

  useEffect(() => {
    void fetch('/api/auth/session')
      .then((r) => r.json())
      .then((s) => s?.user && setName(firstNameOf({ name: s.user.name ?? '', email: s.user.email ?? '', role: 'user' })))
      .catch(() => {})
  }, [])

  const k = data?.kpis
  const noSends = (data?.deliverability.sent ?? 0) === 0
  const noPrev = (data?.previousSent ?? 0) === 0

  return (
    <div className="space-y-5">
      {/* hero: greeting on the left, the 10-second welcome animation on the right (below on phones) */}
      <div className="relative overflow-hidden rounded-3xl border border-hairline bg-gradient-to-br from-white via-ice-50 to-lav-50 p-5 shadow-[var(--shadow-card)] sm:p-7">
        <div className="relative grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_minmax(300px,400px)] md:gap-8">
          <div className="flex items-center gap-4">
            <span className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full bg-white shadow-[var(--shadow-card)]">
              <BrandEmblem size={58} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[26px] leading-tight font-extrabold tracking-tight text-ink-900 sm:text-[32px]">
                {greeting()}
                {name ? `, ${name}` : ''}!
              </h1>
              <p className="mt-1 text-[14.5px] text-ink-500">Let&rsquo;s grow a greener tomorrow together.</p>
            </div>
          </div>
          <WelcomeVideo />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 className="min-w-0 text-[17px] leading-tight font-bold tracking-tight text-ink-900">
          Overview <span className="font-medium text-ink-400">· {rangeLabel(range)}</span>
        </h2>
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          {updated && <span className="hidden text-xs whitespace-nowrap text-ink-400 sm:inline">Updated {timeAgo(updated)}</span>}
          <button
            type="button"
            onClick={() => void load(range)}
            aria-label="Refresh the dashboard"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-hairline bg-white text-ink-700 shadow-sm hover:border-brand-400 hover:text-brand-700"
          >
            {loading ? <Spinner /> : <ZIcon d="M20 11a8 8 0 10-2.3 5.7 M20 4v7h-7" size={17} />}
          </button>
          <DateRangePicker value={range} onChange={setRange} className="min-w-0 flex-1 sm:flex-none" />
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {!data && loading && (
        <div className="grid grid-cols-1 gap-4 min-[520px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="card h-[132px] animate-pulse bg-ice-50" />
          ))}
        </div>
      )}

      {data && k && (
        <>
          {!data.hasSends && (
            <Alert tone="info" title="No campaigns have been sent yet">
              Your numbers will appear here after the first campaign goes out.{' '}
              <Link href="/campaigns/new" className="font-semibold text-brand-700 underline">
                Create a campaign
              </Link>
            </Alert>
          )}

          {/* KPI row */}
          <div className="grid grid-cols-1 gap-4 min-[520px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            <KpiCard
              label="Total Campaigns"
              value={<CountUp value={k.campaigns.value} />}
              icon={ZP.mail}
              tint="bg-ice-200 text-teal-600"
              kpi={k.campaigns}
              color={C.green}
              delta={<Delta cur={k.campaigns.value} prev={k.campaigns.previous} kind="pct" />}
            />
            <KpiCard
              label="Total Contacts"
              value={<CountUp value={k.contacts.value} />}
              icon={ZP.users}
              tint="bg-leaf-100 text-leaf-700"
              kpi={k.contacts}
              color={C.green}
              delta={
                <span className="text-xs text-ink-500">
                  <strong className="text-brand-600">+{fmtNum(k.contacts.newInRange)}</strong> new
                  {k.contacts.growthPct != null && k.contacts.newInRange > 0 && ` (${k.contacts.growthPct.toFixed(1)}%)`}
                </span>
              }
            />
            <KpiCard
              label="Open Rate"
              value={noSends ? '—' : <CountUp value={k.openRate.value} format={(n) => fmtPct(n)} />}
              icon={ZP.eye}
              tint="bg-sky-100 text-sky-700"
              kpi={k.openRate}
              color={C.green}
              delta={<Delta cur={k.openRate.value} prev={k.openRate.previous} kind="pp" empty={noSends} noPrev={noPrev} />}
            />
            <KpiCard
              label="Click Rate"
              value={noSends ? '—' : <CountUp value={k.clickRate.value} format={(n) => fmtPct(n)} />}
              icon={ZP.cursor}
              tint="bg-violet-100 text-violet-700"
              kpi={k.clickRate}
              color={C.blue}
              delta={<Delta cur={k.clickRate.value} prev={k.clickRate.previous} kind="pp" empty={noSends} noPrev={noPrev} />}
            />
            <KpiCard
              label="Bounce Rate"
              value={noSends ? '—' : <CountUp value={k.bounceRate.value} format={(n) => fmtPct(n)} />}
              icon={ZP.alert}
              tint="bg-amber-100 text-amber-700"
              kpi={k.bounceRate}
              color={C.amber}
              delta={<Delta cur={k.bounceRate.value} prev={k.bounceRate.previous} kind="pp" goodWhen="down" empty={noSends} noPrev={noPrev} />}
            />
          </div>

          {/* performance + recent campaigns */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Card
              title="Campaign Performance"
              subtitle={`${rangeLabel(range)}. Each day shows the messages sent that day: how many people opened or clicked, out of those sent.`}
            >
              <LineChart
                key={rangeLabel(range)}
                labels={data.performance.days.map(fmtDayShort)}
                tooltipLabels={data.performance.days.map(fmtDayKey)}
                series={[
                  { key: 'open', label: 'Open rate', color: C.green, values: data.performance.openRate },
                  { key: 'click', label: 'Click rate', color: C.blue, values: data.performance.clickRate },
                ]}
                format={(n) => `${n.toFixed(1)}%`}
                axisFormat={(n) => `${Math.round(n)}%`}
                max={100}
                emptyText="No messages were sent in this period."
              />
            </Card>

            <Card
              title="Recent Campaigns"
              actions={
                <Link href="/" className="text-[13px] font-semibold text-teal-600 hover:underline">
                  View all →
                </Link>
              }
            >
              {data.recentCampaigns.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">No campaigns yet.</p>
              ) : (
                <ul className="divide-y divide-hairline">
                  {data.recentCampaigns.map((c) => (
                    <li key={c.id}>
                      <Link href={c.status === 'draft' || c.status === 'sending' ? `/campaigns/${c.id}` : `/reports/${c.id}`} className="flex items-center gap-3 py-3 hover:bg-ice-50/60">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-leaf-100 to-ice-200 text-brand-600">
                          <ZIcon d={ZP.mail} size={20} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-ink-900">{c.name}</span>
                          <span className="mt-0.5 flex items-center gap-2">
                            <StatusPill status={c.status} />
                            {c.sentOn && <span className="text-xs text-ink-400">{fmtDayKey(c.sentOn.slice(0, 10))}</span>}
                          </span>
                        </span>
                        <span className="w-16 shrink-0 text-right">
                          {c.openRate == null ? (
                            <span className="text-ink-400">—</span>
                          ) : (
                            <>
                              <span className="tabular block text-[14px] font-bold text-ink-900">{fmtPct(c.openRate, 0)}</span>
                              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-ice-100">
                                <span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, c.openRate)}%` }} />
                              </span>
                            </>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-ink-400">Percentage shown is the open rate.</p>
            </Card>
          </div>

          {/* insights assistant + engagement funnel */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <InsightsAssistant query={rangeQuery(range)} />
            <Card title="Engagement Funnel" subtitle={`${rangeLabel(range)}. From messages sent to people who opened and clicked.`}>
              {noSends ? (
                <p className="py-6 text-center text-sm text-ink-500">No messages were sent in this period.</p>
              ) : (
                <HBars
                  key={rangeLabel(range)}
                  total={data.engagement.sent}
                  items={[
                    { label: 'Sent', value: data.engagement.sent, color: C.green },
                    { label: 'Delivered', value: data.engagement.delivered, color: '#2fb574' },
                    { label: 'Opened', value: data.engagement.opened, color: C.blue },
                    { label: 'Clicked', value: data.engagement.clicked, color: C.violet },
                    { label: 'Bounced', value: data.engagement.bounced, color: C.amber },
                  ]}
                />
              )}
              <p className="mt-3 text-xs text-ink-400">Each recipient is counted once. Percentages are out of messages sent.</p>
            </Card>
          </div>

          {/* audience, deliverability, topics */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
            <Card title="Audience Growth" className="relative overflow-hidden">
              <SeedlingArt className="pointer-events-none absolute -right-2 bottom-0 h-40 w-52 opacity-90" />
              <p className="tabular text-[34px] leading-none font-extrabold tracking-tight text-brand-700">+<CountUp value={data.audience.newContacts} /></p>
              <p className="mt-1 text-sm text-ink-500">
                New contacts, {rangeLabel(range).toLowerCase()}
              </p>
              <p className="mt-1 text-xs text-ink-400">
                Previous period: +{fmtNum(data.audience.previous)}. Total now {fmtNum(data.totalContacts)}.
              </p>
              <div className="relative mt-4 max-w-[60%] pt-6">
                <MiniBars labels={data.days.map(fmtDayKey)} values={data.audience.daily} color={C.green} />
              </div>
            </Card>

            <Card title="Deliverability">
              <div className="flex items-center gap-5">
                <div>
                  <p className="tabular text-[34px] leading-none font-extrabold tracking-tight text-ink-900">{noSends ? '—' : <CountUp value={data.deliverability.rate ?? 0} format={(n) => fmtPct(n)} />}</p>
                  <p className="mt-1 text-sm text-ink-500">Delivery rate</p>
                </div>
                <Ring
                  value={data.deliverability.rate}
                  color={C.green}
                  size={104}
                  stroke={12}
                  label={`Delivery rate ${fmtPct(data.deliverability.rate)}`}
                  center={<span className="text-[11px] leading-tight font-semibold text-ink-500">{noSends ? 'No sends' : 'of sent'}</span>}
                />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  ['Sent', data.deliverability.sent],
                  ['Delivered', data.deliverability.delivered],
                  ['Bounced', data.deliverability.bounced],
                ].map(([l, v]) => (
                  <div key={l as string} className="rounded-xl bg-ice-50 px-2 py-2">
                    <dd className="tabular text-[16px] font-bold text-ink-900">{fmtNum(v as number)}</dd>
                    <dt className="text-xs text-ink-500">{l}</dt>
                  </div>
                ))}
              </dl>
              {data.deliverability.failed > 0 && <p className="mt-2 text-xs text-amber-700">{fmtNum(data.deliverability.failed)} could not be sent and are not counted above.</p>}
            </Card>

            <Card
              title="Top Topics"
              className="relative overflow-hidden lg:col-span-2 xl:col-span-1"
              actions={
                <Link href="/contacts/topics" className="text-[13px] font-semibold text-teal-600 hover:underline">
                  View details →
                </Link>
              }
            >
              {data.topTopics.length === 0 ? (
                <p className="py-6 text-sm text-ink-500">
                  No contacts have a topic yet.{' '}
                  <Link href="/contacts/topics" className="font-semibold text-brand-700 underline">
                    Manage topics
                  </Link>
                </p>
              ) : (
                <ul className="space-y-3.5">
                  {data.topTopics.map((t) => (
                    <li key={t.id} className="grid grid-cols-[minmax(90px,1fr)_44px_minmax(60px,1.2fr)] items-center gap-3 text-sm">
                      <span className="truncate font-medium text-ink-900" title={t.name}>{t.name}</span>
                      <span className="tabular text-right text-ink-500">{t.share.toFixed(0)}%</span>
                      <span className="h-2 overflow-hidden rounded-full bg-ice-100">
                        <span className="block h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" style={{ width: `${Math.min(100, t.share)}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-ink-400">Share of all contacts. A contact can have more than one topic.</p>
            </Card>
          </div>

          {/* quick actions, activity, brand card */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-[1.1fr_1.2fr_0.8fr]">
            <Card title="Quick Actions">
              <div className="grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-3">
                {QUICK.map((q) => (
                  <Link
                    key={q.href}
                    href={q.href}
                    className="flex min-h-[92px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-hairline bg-ice-50/70 px-3 py-4 text-center text-[13px] leading-tight font-semibold text-ink-900 transition hover:-translate-y-0.5 hover:border-brand-400 hover:bg-white hover:shadow-[var(--shadow-card)]"
                  >
                    <ZIcon d={q.icon} size={24} strokeWidth={1.6} className="shrink-0 text-brand-600" />
                    <span className="min-w-0 break-words">{q.label}</span>
                  </Link>
                ))}
              </div>
            </Card>

            <Card title="Recent Activity">
              {data.activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">Nothing has happened yet.</p>
              ) : (
                <ul className="divide-y divide-hairline">
                  {data.activity.map((a) => {
                    const ic = ACTIVITY_ICON[a.kind]
                    return (
                      <li key={a.id}>
                        <Link href={a.href} className="flex items-center gap-3 py-2.5 hover:bg-ice-50/60">
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ic.cls}`}>
                            <ZIcon d={ic.d} size={16} />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink-900" title={a.text}>
                            {a.text}
                          </span>
                          <span className="shrink-0 text-xs text-ink-400">{timeAgo(a.at)}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            <div className="card relative hidden min-h-[220px] overflow-hidden lg:block xl:block">
              <HillTreeArt className="absolute inset-0 h-full w-full" />
              <div className="relative p-5">
                <ZIcon d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14z M5 19c3-5 6-8 10-10" size={22} className="text-brand-600" />
                <p className="mt-2 text-[17px] leading-snug font-extrabold text-ink-900">
                  Together for
                  <br />a Greener Planet
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
