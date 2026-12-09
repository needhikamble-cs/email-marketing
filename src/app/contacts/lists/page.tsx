'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'

import { ListFormModal, TagInput } from '@/components/lists/ListFormModal'
import { ICON_PATHS, Icon, Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { Modal } from '@/components/lists/Modal'
import { Alert, Button, Field, Spinner, inputClass } from '@/components/ui'
import { Caret, ZIcon, ZP } from '@/components/zc/icons'
import { ChipSelect, FilterSection, PageHeader, Pager, ZButton, zButtonClass } from '@/components/zc/ui'
import { SORT_KEYS, SORT_LABEL, formatCreated, parseSort, type SortKey } from '@/lib/listFilters'
import type { ListRow, OwnerOption } from '@/lib/listsManage'

interface Facets {
  owners: { id: string; name: string; count: number }[]
  tags: { tag: string; n: number }[]
  all: number
  mine: number
  favorites: number
  unsubscribed: number
}
interface Response {
  lists: ListRow[]
  total: number
  page: number
  pages: number
  pageSize: number
  facets: Facets
  owners: OwnerOption[]
  me: { id: string; role: 'admin' | 'user' }
}

interface Filters {
  owners: string[]
  optIn: '' | 'subscribed' | 'has-unsubscribed'
  created: '' | 'today' | '7d' | '30d' | '90d' | 'custom'
  from: string
  to: string
  tag: string
  view: 'all' | 'mine' | 'favorites'
}
const NO_FILTERS: Filters = { owners: [], optIn: '', created: '', from: '', to: '', tag: '', view: 'all' }

type Dialog =
  | null
  | { type: 'create' }
  | { type: 'edit'; list: ListRow }
  | { type: 'delete'; ids: string[]; allMatching: boolean; count: number }
  | { type: 'update'; ids: string[]; allMatching: boolean; count: number }
  | { type: 'owner'; ids: string[]; allMatching: boolean; count: number }

const CREATED_OPTIONS: [Filters['created'], string][] = [
  ['', 'Any time'],
  ['today', 'Today'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
  ['90d', 'Last 90 days'],
  ['custom', 'Custom date range'],
]

function ListsInner() {
  const params = useSearchParams()
  const [data, setData] = useState<Response | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [sort, setSort] = useState<SortKey>('created_desc')
  const [page, setPage] = useState(1)
  const [showFilters, setShowFilters] = useState(false)
  /** Which filter sections are switched on (a ticked box shows that filter's choices). */
  const [on, setOn] = useState({ owners: false, optIn: false, created: false })

  const [selected, setSelected] = useState<Set<string>>(new Set())
  /** "Every list matching the filters", not just the ticked ones. */
  const [allMatching, setAllMatching] = useState(false)
  const [dialog, setDialog] = useState<Dialog>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1)
      setSearch(q)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  /** The filter as query parameters (also what a bulk "select all matching" sends). */
  const filterParams = useMemo(() => {
    const p = new URLSearchParams()
    if (search) p.set('q', search)
    if (filters.owners.length) p.set('owners', filters.owners.join(','))
    if (filters.optIn) p.set('optIn', filters.optIn)
    if (filters.created) p.set('created', filters.created)
    if (filters.created === 'custom') {
      if (filters.from) p.set('from', filters.from)
      if (filters.to) p.set('to', filters.to)
    }
    if (filters.tag) p.set('tag', filters.tag)
    if (filters.view !== 'all') p.set('view', filters.view)
    return p
  }, [search, filters])

  const filterBody = useMemo(
    () => ({
      q: search || undefined,
      owners: filters.owners.length ? filters.owners : undefined,
      optIn: filters.optIn,
      created: filters.created || undefined,
      from: filters.created === 'custom' && filters.from ? filters.from : undefined,
      to: filters.created === 'custom' && filters.to ? filters.to : undefined,
      tag: filters.tag || undefined,
      view: filters.view,
    }),
    [search, filters],
  )

  const load = useCallback(async () => {
    const p = new URLSearchParams(filterParams)
    p.set('sort', sort)
    p.set('page', String(page))
    try {
      const res = await fetch(`/api/lists/manage?${p}`)
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? 'Could not load the lists.')
      setData(d)
      setError('')
      if (d.page !== page) setPage(d.page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the lists.')
    } finally {
      setLoading(false)
    }
  }, [filterParams, sort, page])

  useEffect(() => {
    void load()
  }, [load])

  // A different set of lists means the old ticks no longer describe what is on screen.
  useEffect(() => {
    setSelected(new Set())
    setAllMatching(false)
  }, [filterParams])

  const rows = data?.lists ?? []
  const me = data?.me ?? { id: '', role: 'user' as const }
  const activeFilters =
    filters.owners.length + (filters.optIn ? 1 : 0) + (filters.created ? 1 : 0) + (filters.tag ? 1 : 0) + (filters.view !== 'all' ? 1 : 0) + (search ? 1 : 0)
  const pageAllPicked = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const selectedCount = allMatching ? (data?.total ?? 0) : selected.size
  const hasSelection = selectedCount > 0

  function setFilter(patch: Partial<Filters>) {
    setPage(1)
    setFilters((f) => ({ ...f, ...patch }))
  }

  function clearAll() {
    setPage(1)
    setFilters(NO_FILTERS)
    setQ('')
    setSearch('')
    setOn({ owners: false, optIn: false, created: false })
  }

  const ownerOptions = useMemo(() => {
    const opts = [...(data?.facets.owners ?? [])]
    if (me.id && !opts.some((o) => o.id === me.id)) opts.unshift({ id: me.id, name: 'You', count: 0 })
    return opts.sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : a.name.localeCompare(b.name)))
  }, [data, me.id])

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json()
    if (!res.ok) throw new Error(d.error ?? 'Something went wrong.')
    return d
  }

  async function toggleFavorite(row: ListRow) {
    setError('')
    // Show the change at once; the reload below confirms it from the database.
    setData((d) => (d ? { ...d, lists: d.lists.map((l) => (l.id === row.id ? { ...l, favorite: !row.favorite } : l)) } : d))
    try {
      await post('/api/lists/favorite', { listId: row.id, favorite: !row.favorite })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the favourite.')
    }
    void load()
  }

  /** Runs a bulk action on the ticked lists, or on every list matching the filters. */
  async function bulk(body: Record<string, unknown>, ids: string[], matching: boolean) {
    const d = await post('/api/lists/bulk', { ...body, ...(matching ? { filter: filterBody } : { ids }) })
    setSelected(new Set())
    setAllMatching(false)
    void load()
    return d as { done: number; notAllowed: number; missing: number }
  }

  const skipNote = (r: { notAllowed: number; missing: number }) =>
    (r.notAllowed ? ` ${r.notAllowed} list${r.notAllowed === 1 ? ' was' : 's were'} skipped because only the owner or an administrator can change ${r.notAllowed === 1 ? 'it' : 'them'}.` : '') +
    (r.missing ? ` ${r.missing} no longer existed.` : '')

  const selectionIds = () => [...selected]
  const exportHref = hasSelection
    ? allMatching
      ? `/api/lists/export-lists?${filterParams}`
      : `/api/lists/export-lists?ids=${encodeURIComponent(selectionIds().join(','))}`
    : `/api/lists/export-lists?${filterParams}`

  const viewLabel = filters.tag ? `Tag: ${filters.tag}` : filters.view === 'mine' ? 'My lists' : filters.view === 'favorites' ? 'Favourites' : 'All lists'

  // Opened from the + menu at the top (?create=1). The parameter is removed once used.
  const ready = Boolean(data)
  useEffect(() => {
    if (params.get('create') === '1' && ready) {
      setDialog({ type: 'create' })
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [params, ready])

  const sortLabel = SORT_LABEL[sort]

  return (
    <div>
      <PageHeader
        crumbs={[{ label: 'Contacts', href: '/contacts' }, { label: 'Manage Lists' }]}
        titleText="Manage Lists"
        compact
        title={
          <span className="flex items-center gap-8">
            Lists
            <Menu
              ariaLabel="Browse lists by folder"
              className="flex items-center gap-1.5 text-zc-text-2 hover:text-zc-orange"
              label={
                <>
                  <ZIcon d={ZP.folder} size={24} strokeWidth={1.5} />
                  {viewLabel !== 'All lists' && <span className="text-[14px]">{viewLabel}</span>}
                  <Caret size={10} />
                </>
              }
            >
              {(close) => (
                <>
                  <MenuHeading>Browse</MenuHeading>
                  {(
                    [
                      ['all', 'All lists', data?.facets.all],
                      ['mine', 'My lists', data?.facets.mine],
                      ['favorites', 'Favourites', data?.facets.favorites],
                    ] as ['all' | 'mine' | 'favorites', string, number | undefined][]
                  ).map(([v, label, n]) => (
                    <MenuItem
                      key={v}
                      onClick={() => {
                        setFilter({ view: v, tag: '' })
                        close()
                      }}
                    >
                      <span className="flex justify-between gap-6">
                        <span>
                          {!filters.tag && filters.view === v ? '✓ ' : ''}
                          {label}
                        </span>
                        <span className="text-zc-muted">{n ?? 0}</span>
                      </span>
                    </MenuItem>
                  ))}
                  <MenuHeading>Tags</MenuHeading>
                  {(data?.facets.tags.length ?? 0) === 0 && <p className="px-4 py-2 text-xs text-zc-muted">No tags yet. Add tags when you create or edit a list.</p>}
                  {data?.facets.tags.map((t) => (
                    <MenuItem
                      key={t.tag}
                      onClick={() => {
                        setFilter({ tag: t.tag, view: 'all' })
                        close()
                      }}
                    >
                      <span className="flex justify-between gap-6">
                        <span>
                          {filters.tag.toLowerCase() === t.tag.toLowerCase() ? '✓ ' : ''}
                          {t.tag}
                        </span>
                        <span className="text-zc-muted">{t.n}</span>
                      </span>
                    </MenuItem>
                  ))}
                </>
              )}
            </Menu>
          </span>
        }
        actions={
          <>
            <ZButton onClick={() => setDialog({ type: 'create' })}>Create List</ZButton>
            <Menu
              align="right"
              ariaLabel="More actions"
              className={zButtonClass('outline', 'pr-3.5')}
              label={
                <>
                  More <Caret size={9} />
                </>
              }
            >
              {(close) => (
                <>
                  <MenuItem href={`/api/lists/export-lists?${filterParams}`} onClick={close}>
                    Export lists{activeFilters ? ' (current filters)' : ''}
                  </MenuItem>
                  <MenuHeading>On selected lists</MenuHeading>
                  <MenuItem
                    disabled={!hasSelection}
                    hint="Tick some lists first"
                    onClick={() => {
                      setDialog({ type: 'update', ids: selectionIds(), allMatching, count: selectedCount })
                      close()
                    }}
                  >
                    Bulk update details
                  </MenuItem>
                  <MenuItem
                    disabled={!hasSelection}
                    hint="Tick some lists first"
                    onClick={() => {
                      setDialog({ type: 'owner', ids: selectionIds(), allMatching, count: selectedCount })
                      close()
                    }}
                  >
                    Change owner
                  </MenuItem>
                  <MenuItem
                    danger
                    disabled={!hasSelection}
                    hint="Tick some lists first"
                    onClick={() => {
                      setDialog({ type: 'delete', ids: selectionIds(), allMatching, count: selectedCount })
                      close()
                    }}
                  >
                    Bulk delete
                  </MenuItem>
                </>
              )}
            </Menu>
          </>
        }
      />

      {(error || notice) && (
        <div className="space-y-2 px-5 pt-3">
          {error && <Alert tone="error">{error}</Alert>}
          {notice && <Alert tone="success">{notice}</Alert>}
        </div>
      )}

      <div className="flex flex-col lg:h-[calc(100vh-130px)] lg:flex-row">
        <button
          type="button"
          className="mx-5 mt-3 rounded-[3px] border border-zc-line px-3 py-2 text-left text-[14px] lg:hidden"
          onClick={() => setShowFilters((s) => !s)}
          aria-expanded={showFilters}
        >
          Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>

        {/* Filter panel */}
        <aside className={`${showFilters ? 'block' : 'hidden'} zc-scroll w-full shrink-0 border-[#f4f4f4] px-5 pt-[22px] pb-8 lg:block lg:w-[300px] lg:overflow-y-auto lg:border-r`}>
          <div className="mb-[9px] flex h-5 items-center justify-between">
            <h2 className="text-[16px] tracking-[0.01em] text-zc-muted uppercase">Filter by</h2>
            {activeFilters > 0 && (
              <button type="button" onClick={clearAll} className="text-[13px] text-zc-link hover:underline">
                Clear filters
              </button>
            )}
          </div>

          <FilterSection
            label="List Owner"
            checked={on.owners}
            onChange={(v) => {
              setOn((o) => ({ ...o, owners: v }))
              if (!v) setFilter({ owners: [] })
            }}
          >
            <ChipSelect
              ariaLabel="Choose list owners"
              options={ownerOptions.map((o) => ({ id: o.id, label: o.id === me.id ? 'Me' : o.name }))}
              value={filters.owners}
              onChange={(owners) => setFilter({ owners })}
              emptyText="No lists yet."
            />
          </FilterSection>

          <FilterSection
            label="Form Opt-in"
            checked={on.optIn}
            onChange={(v) => {
              setOn((o) => ({ ...o, optIn: v }))
              if (!v) setFilter({ optIn: '' })
            }}
          >
            <div className="space-y-2 text-[14px] text-zc-text">
              {(
                [
                  ['subscribed', 'Fully subscribed (no one has unsubscribed)'],
                  ['has-unsubscribed', 'Has unsubscribed contacts'],
                ] as [Filters['optIn'], string][]
              ).map(([v, label]) => (
                <label key={v} className="flex cursor-pointer items-start gap-2.5">
                  <input type="radio" name="optin" className="zc-check mt-0.5" checked={filters.optIn === v} onChange={() => setFilter({ optIn: v })} />
                  <span>{label}</span>
                </label>
              ))}
              <p className="text-[12px] text-zc-muted">Signup forms and double opt-in are not set up in this app. Unsubscribes are tracked and shown here.</p>
            </div>
          </FilterSection>

          <FilterSection
            label="Created Date"
            checked={on.created}
            onChange={(v) => {
              setOn((o) => ({ ...o, created: v }))
              if (!v) setFilter({ created: '' })
            }}
          >
            <div className="space-y-2 text-[14px] text-zc-text">
              {CREATED_OPTIONS.filter(([v]) => v !== '').map(([v, label]) => (
                <label key={v} className="flex cursor-pointer items-center gap-2.5">
                  <input type="radio" name="created" className="zc-check" checked={filters.created === v} onChange={() => setFilter({ created: v })} />
                  {label}
                </label>
              ))}
              {filters.created === 'custom' && (
                <div className="space-y-2 pt-1">
                  <Field label="From">
                    <input type="date" className={inputClass} value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter({ from: e.target.value })} />
                  </Field>
                  <Field label="To">
                    <input type="date" className={inputClass} value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value })} />
                  </Field>
                </div>
              )}
            </div>
          </FilterSection>
        </aside>

        {/* List display */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col px-5 lg:pr-[22px] lg:pl-[21px]">
          <div className="flex flex-wrap items-center gap-3 border-b border-[#f4f4f4] pt-2 pb-2.5">
            <label className="flex cursor-pointer items-center gap-[5px] text-[14px] text-zc-text">
              <input
                type="checkbox"
                className="zc-check"
                aria-label="Select all lists on this page"
                checked={pageAllPicked || allMatching}
                onChange={(e) => {
                  setAllMatching(false)
                  setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
                }}
              />
              {hasSelection ? `${selectedCount.toLocaleString('en-IN')} selected` : 'Select All'}
            </label>

            {hasSelection && (
              <div className="flex flex-wrap items-center gap-2">
                <ZButton variant="outline" onClick={() => setDialog({ type: 'update', ids: selectionIds(), allMatching, count: selectedCount })}>
                  Update details
                </ZButton>
                <ZButton variant="outline" onClick={() => setDialog({ type: 'owner', ids: selectionIds(), allMatching, count: selectedCount })}>
                  Change owner
                </ZButton>
                <a href={exportHref} className={zButtonClass('outline')}>
                  Export selected
                </a>
                <ZButton variant="danger" onClick={() => setDialog({ type: 'delete', ids: selectionIds(), allMatching, count: selectedCount })}>
                  Delete selected
                </ZButton>
              </div>
            )}

            <div className="ml-auto flex flex-wrap items-center gap-4">
              {searchOpen || q ? (
                <input
                  autoFocus
                  className="h-9 w-full rounded-[3px] border border-zc-line px-3 text-[14px] text-zc-text placeholder:text-zc-muted focus:border-zc-orange sm:w-60"
                  placeholder="Search name, description, owner…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onBlur={() => {
                    if (!q) setSearchOpen(false)
                  }}
                  aria-label="Search lists"
                />
              ) : (
                <button
                  type="button"
                  aria-label="Search lists"
                  title="Search lists"
                  onClick={() => setSearchOpen(true)}
                  className="flex h-9 w-11 items-center justify-center rounded-[3px] border border-zc-line bg-white text-[#252525] hover:bg-zc-hover"
                >
                  <ZIcon d={ZP.search} size={20} />
                </button>
              )}
              <Menu
                align="right"
                ariaLabel="Sort lists"
                className="flex items-center gap-2 text-[14px] text-zc-text-2 hover:text-zc-orange"
                label={
                  <>
                    Sort by : {sortLabel}
                    <Icon d={ICON_PATHS.chevron} size={18} />
                  </>
                }
              >
                {(close) => (
                  <>
                    {SORT_KEYS.map((k) => (
                      <MenuItem
                        key={k}
                        onClick={() => {
                          setPage(1)
                          setSort(parseSort(k))
                          close()
                        }}
                      >
                        {sort === k ? '✓ ' : ''}
                        {SORT_LABEL[k]}
                      </MenuItem>
                    ))}
                  </>
                )}
              </Menu>
            </div>
          </div>

          {pageAllPicked && !allMatching && (data?.total ?? 0) > rows.length && (
            <p className="border-b border-[#f4f4f4] bg-[#f3f9fe] px-4 py-2 text-[14px]">
              All {rows.length} lists on this page are selected.{' '}
              <button type="button" className="font-bold text-zc-link underline" onClick={() => setAllMatching(true)}>
                Select all {(data?.total ?? 0).toLocaleString('en-IN')} lists{activeFilters ? ' matching your filters' : ''}
              </button>
            </p>
          )}
          {allMatching && (
            <p className="border-b border-[#f4f4f4] bg-[#f3f9fe] px-4 py-2 text-[14px]">
              All {(data?.total ?? 0).toLocaleString('en-IN')} lists{activeFilters ? ' matching your filters' : ''} are selected.{' '}
              <button type="button" className="font-bold text-zc-link underline" onClick={() => { setAllMatching(false); setSelected(new Set()) }}>
                Clear selection
              </button>
            </p>
          )}

          <div className="zc-scroll min-h-0 flex-1 lg:overflow-y-auto">
            {loading ? (
              <p className="flex items-center gap-2 px-1 py-8 text-[14px] text-zc-muted">
                <Spinner /> Loading lists…
              </p>
            ) : rows.length === 0 ? (
              <div className="px-4 py-10 text-center text-[14px] text-zc-muted">
                {(data?.facets.all ?? 0) === 0 ? (
                  <>
                    <p>You have no lists yet.</p>
                    <div className="mt-3">
                      <ZButton onClick={() => setDialog({ type: 'create' })}>Create your first list</ZButton>
                    </div>
                  </>
                ) : (
                  <>
                    <p>No lists match your search and filters.</p>
                    <button type="button" onClick={clearAll} className="mt-2 text-zc-link hover:underline">
                      Clear filters
                    </button>
                  </>
                )}
              </div>
            ) : (
              <ul>
                {rows.map((r) => {
                  const created = formatCreated(r.createdAt)
                  const isSelected = allMatching || selected.has(r.id)
                  return (
                    <li key={r.id} className={`group flex items-start border-b border-[#f4f4f4] py-5 ${isSelected ? 'bg-[#f3f9fe]' : 'hover:bg-[#fafafa]'}`}>
                      <div className="w-[38px] shrink-0 pt-[2px]">
                        <input
                          type="checkbox"
                          className={`zc-check ${hasSelection ? '' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}`}
                          aria-label={`Select ${r.name}`}
                          checked={isSelected}
                          disabled={allMatching}
                          onChange={(e) => {
                            const next = new Set(selected)
                            if (e.target.checked) next.add(r.id)
                            else next.delete(r.id)
                            setSelected(next)
                          }}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link href={`/contacts/${r.id}`} className="block truncate text-[18px] leading-[22px] text-[#282828] hover:text-zc-orange">
                          {r.name} ({r.contactCount.toLocaleString('en-IN')})
                        </Link>
                        <p className="mt-2.5 text-[12px] leading-[15px] text-[#5b5b5b]">
                          Created on - {created.date} {created.time}
                        </p>
                        {r.description && <p className="mt-1 truncate text-[13px] leading-[17px] text-zc-muted">{r.description}</p>}
                      </div>
                      <div className="ml-4 flex shrink-0 flex-wrap items-center justify-end gap-1.5 text-[12px]">
                        {r.tags.map((t) => (
                          <button key={t} type="button" onClick={() => setFilter({ tag: t, view: 'all' })} className="hidden rounded-full bg-zc-chip px-2.5 py-0.5 text-zc-text hover:bg-[#d9e5ec] md:inline" title={`Show lists tagged ${t}`}>
                            {t}
                          </button>
                        ))}
                        {r.unsubscribedCount > 0 && <span className="rounded bg-red-100 px-2 py-0.5 font-bold text-red-800">{r.unsubscribedCount} unsubscribed</span>}
                        {r.invalidCount > 0 && <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-800">{r.invalidCount} invalid</span>}
                        <span className="hidden pl-1 text-[13px] text-zc-muted lg:inline">Owner: {r.ownerId === me.id ? `${r.ownerName} (you)` : r.ownerName}</span>
                        <button
                          type="button"
                          aria-pressed={r.favorite}
                          aria-label={r.favorite ? `Remove ${r.name} from favourites` : `Add ${r.name} to favourites`}
                          title={r.favorite ? 'Remove from favourites' : 'Add to favourites'}
                          onClick={() => void toggleFavorite(r)}
                          className={`rounded p-1.5 hover:bg-zc-hover ${r.favorite ? 'text-red-600' : 'text-zc-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}`}
                        >
                          <ZIcon d={ZP.heart} size={18} className={r.favorite ? 'fill-current' : ''} />
                        </button>
                        <span className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                          <Menu align="right" fixed ariaLabel={`Actions for ${r.name}`} className="rounded p-1.5 text-zc-text-2 hover:bg-zc-hover" label={<Icon d={ICON_PATHS.dots} />}>
                            {(close) => (
                              <>
                                <MenuItem to={`/contacts/${r.id}`} onClick={close}>
                                  Open list
                                </MenuItem>
                                <MenuItem disabled={!r.canEdit} hint="Only the owner or an administrator" onClick={() => { setDialog({ type: 'edit', list: r }); close() }}>
                                  Edit details
                                </MenuItem>
                                <MenuItem href={`/api/lists/export?id=${encodeURIComponent(r.id)}`} onClick={close}>
                                  Export contacts (CSV)
                                </MenuItem>
                                <MenuItem danger disabled={!r.canEdit} hint="Only the owner or an administrator" onClick={() => { setDialog({ type: 'delete', ids: [r.id], allMatching: false, count: 1 }); close() }}>
                                  Delete list
                                </MenuItem>
                              </>
                            )}
                          </Menu>
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {(data?.pages ?? 1) > 1 && (
            <div className="border-t border-[#f4f4f4]">
              <Pager page={data?.page ?? 1} pages={data?.pages ?? 1} total={data?.total ?? 0} pageSize={data?.pageSize ?? 20} onPage={setPage} noun={data?.total === 1 ? 'list' : 'lists'} />
            </div>
          )}
        </section>
      </div>

      {dialog?.type === 'create' && data && (
        <ListFormModal
          mode="create"
          owners={data.owners}
          me={me}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDialog(null)
            setNotice(m)
            setSort('created_desc')
            setPage(1)
            void load()
          }}
        />
      )}
      {dialog?.type === 'edit' && data && (
        <ListFormModal
          mode="edit"
          list={dialog.list}
          owners={data.owners}
          me={me}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDialog(null)
            setNotice(m)
            void load()
          }}
        />
      )}
      {dialog?.type === 'delete' && (
        <DeleteDialog
          count={dialog.count}
          onClose={() => setDialog(null)}
          onConfirm={async (deleteContacts) => {
            const r = await bulk({ action: 'delete', deleteContacts }, dialog.ids, dialog.allMatching)
            setDialog(null)
            setNotice(`Deleted ${r.done} list${r.done === 1 ? '' : 's'}. ${deleteContacts ? 'Their contacts were deleted too.' : 'Their contacts were kept.'}${skipNote(r)}`)
          }}
        />
      )}
      {dialog?.type === 'update' && (
        <UpdateDialog
          count={dialog.count}
          onClose={() => setDialog(null)}
          onConfirm={async (body) => {
            const r = await bulk({ action: 'update', ...body }, dialog.ids, dialog.allMatching)
            setDialog(null)
            setNotice(`Updated ${r.done} list${r.done === 1 ? '' : 's'}.${skipNote(r)}`)
          }}
        />
      )}
      {dialog?.type === 'owner' && data && (
        <OwnerDialog
          count={dialog.count}
          owners={data.owners}
          me={me}
          onClose={() => setDialog(null)}
          onConfirm={async (ownerId) => {
            const r = await bulk({ action: 'owner', ownerId }, dialog.ids, dialog.allMatching)
            setDialog(null)
            setNotice(`Changed the owner of ${r.done} list${r.done === 1 ? '' : 's'}.${skipNote(r)}`)
          }}
        />
      )}
    </div>
  )
}

export default function ManageListsPage() {
  return (
    <Suspense fallback={null}>
      <ListsInner />
    </Suspense>
  )
}

function DeleteDialog({ count, onClose, onConfirm }: { count: number; onClose: () => void; onConfirm: (deleteContacts: boolean) => Promise<void> }) {
  const [alsoContacts, setAlsoContacts] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Modal
      title={`Delete ${count} list${count === 1 ? '' : 's'}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm(alsoContacts)
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not delete.')
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />} Delete {count === 1 ? 'list' : 'lists'}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-ink-700">
        {error && <Alert tone="error">{error}</Alert>}
        <p>
          The list{count === 1 ? '' : 's'} will be removed. <strong>Their contacts are kept</strong> in your database and stay visible under All contacts as &ldquo;not in any list&rdquo;. Past campaign reports are not affected.
        </p>
        <label className="flex items-start gap-2 border border-red-200 bg-red-50 px-3 py-2">
          <input type="checkbox" className="mt-1" checked={alsoContacts} onChange={(e) => setAlsoContacts(e.target.checked)} />
          <span>
            <span className="font-semibold text-red-800">Also permanently delete the contacts in {count === 1 ? 'this list' : 'these lists'}</span>
            <span className="block text-xs text-red-700">This cannot be undone.</span>
          </span>
        </label>
      </div>
    </Modal>
  )
}

function UpdateDialog({
  count,
  onClose,
  onConfirm,
}: {
  count: number
  onClose: () => void
  onConfirm: (body: { description?: string; addTags?: string[]; removeTags?: string[] }) => Promise<void>
}) {
  const [setDescription, setSetDescription] = useState(false)
  const [description, setDesc] = useState('')
  const [addTags, setAddTags] = useState<string[]>([])
  const [removeTags, setRemoveTags] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nothing = !setDescription && addTags.length === 0 && removeTags.length === 0
  return (
    <Modal
      title={`Update ${count} list${count === 1 ? '' : 's'}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || nothing}
            onClick={async () => {
              setBusy(true)
              setError('')
              try {
                await onConfirm({
                  ...(setDescription ? { description } : {}),
                  ...(addTags.length ? { addTags } : {}),
                  ...(removeTags.length ? { removeTags } : {}),
                })
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not update.')
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />} Apply
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-ink-500">Only what you fill in below is changed. Names stay as they are, because each list needs its own name.</p>
        <div>
          <label className="flex items-center gap-2 text-sm font-semibold text-ink-900">
            <input type="checkbox" checked={setDescription} onChange={(e) => setSetDescription(e.target.checked)} /> Replace the description
          </label>
          {setDescription && <textarea className={`${inputClass} mt-2`} rows={2} maxLength={500} value={description} onChange={(e) => setDesc(e.target.value)} placeholder="New description (leave empty to clear it)" />}
        </div>
        <div>
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Add tags</span>
          <TagInput value={addTags} onChange={setAddTags} />
        </div>
        <div>
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Remove tags</span>
          <TagInput value={removeTags} onChange={setRemoveTags} />
        </div>
      </div>
    </Modal>
  )
}

function OwnerDialog({
  count,
  owners,
  me,
  onClose,
  onConfirm,
}: {
  count: number
  owners: OwnerOption[]
  me: { id: string; role: 'admin' | 'user' }
  onClose: () => void
  onConfirm: (ownerId: string) => Promise<void>
}) {
  const [ownerId, setOwnerId] = useState(owners.find((o) => o.id === me.id)?.id ?? owners[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Modal
      title={`Change owner of ${count} list${count === 1 ? '' : 's'}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !ownerId}
            onClick={async () => {
              setBusy(true)
              setError('')
              try {
                await onConfirm(ownerId)
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not change the owner.')
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />} Change owner
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="New owner">
          <select className={inputClass} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.id === me.id ? ' (you)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-ink-500">
          {me.role === 'admin'
            ? 'As an administrator you can reassign any list.'
            : 'You can reassign only the lists you own. Others are skipped.'}
        </p>
      </div>
    </Modal>
  )
}
