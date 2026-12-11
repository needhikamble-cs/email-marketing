'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useCategories } from '@/components/categories/CategoryPicker'
import { AddContactModal } from '@/components/contacts/AddContactModal'
import { ContactFilterPanel, NO_CONTACT_FILTERS, activeFilterCount, type ContactFilters } from '@/components/contacts/ContactFilters'
import { COLUMNS, ContactsTable, DEFAULT_COLUMNS } from '@/components/contacts/ContactsTable'
import { ListFormModal } from '@/components/lists/ListFormModal'
import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { Alert } from '@/components/ui'
import { Caret, PersonGearIcon, ZIcon, ZP } from '@/components/zc/icons'
import { PageHeader, Pager, ZButton, zButtonClass } from '@/components/zc/ui'
import type { AllContactRow, AllContactsStatus, ContactSortKey } from '@/lib/allContacts'
import type { ContactListSummary } from '@/lib/lists'
import type { OwnerOption } from '@/lib/listsManage'

interface Result {
  contacts: AllContactRow[]
  total: number
  page: number
  pageSize: number
  totals: { all: number; detached: number; unsubscribed: number; invalid: number }
  facets: { owners: { id: string; name: string; lists: number }[]; tags: string[] }
  me: { id: string; role: 'admin' | 'user' } | null
}

const VIEWS: { id: AllContactsStatus; label: string; title: string }[] = [
  { id: 'all', label: 'Marketing Contacts', title: 'Marketing Contacts' },
  { id: 'detached', label: 'Not in any list', title: 'Not in any list' },
  { id: 'unsubscribed', label: 'Unsubscribed', title: 'Unsubscribed Contacts' },
  { id: 'invalid', label: 'Invalid address', title: 'Invalid Addresses' },
]

const COLUMNS_KEY = 'envirocare.contacts.columns'
const PAGE_SIZE_KEY = 'envirocare.contacts.pageSize'

const TOOL_BOX =
  'flex h-9 w-11 items-center justify-center rounded-lg border border-zc-line bg-white text-[#252525] shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:bg-zc-hover'

type Dialog = null | 'add' | 'import' | 'list'

function ContactsInner() {
  const params = useSearchParams()
  const cats = useCategories()
  const [data, setData] = useState<Result | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [view, setView] = useState<AllContactsStatus>('all')
  const [filters, setFilters] = useState<ContactFilters>(NO_CONTACT_FILTERS)
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [sort, setSort] = useState<ContactSortKey>('email')
  const [dir, setDir] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [columns, setColumns] = useState<string[]>(DEFAULT_COLUMNS)
  const [reveal, setReveal] = useState(false)
  const [showFilters, setShowFilters] = useState(false)

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [lists, setLists] = useState<ContactListSummary[]>([])
  const [ownerInfo, setOwnerInfo] = useState<{ owners: OwnerOption[]; me: { id: string; role: 'admin' | 'user' } } | null>(null)

  // Remembered per browser: which columns are shown, and how many rows per page.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(COLUMNS_KEY) ?? 'null')
      if (Array.isArray(saved) && saved.every((c) => typeof c === 'string')) setColumns(saved.filter((c) => COLUMNS.some((d) => d.id === c)))
      const size = Number(window.localStorage.getItem(PAGE_SIZE_KEY))
      if ([25, 50, 100].includes(size)) setPageSize(size)
    } catch {
      /* use the defaults */
    }
  }, [])
  const saveColumns = (next: string[]) => {
    setColumns(next)
    try {
      window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(next))
    } catch {
      /* private mode */
    }
  }
  const savePageSize = (n: number) => {
    setPage(1)
    setPageSize(n)
    try {
      window.localStorage.setItem(PAGE_SIZE_KEY, String(n))
    } catch {
      /* private mode */
    }
  }

  // Links into this page: the search box at the top (?q=), a topic's contact count (?topic=), the + menu (?import=1).
  useEffect(() => {
    const q0 = params.get('q')
    if (q0 !== null) {
      setQ(q0)
      setSearch(q0)
      setSearchOpen(Boolean(q0))
      setPage(1)
    }
    const topic = params.get('topic')
    if (topic) {
      setFilters((f) => ({ ...f, topicsOn: true, topics: [topic] }))
      setPage(1)
    }
    if (params.get('import') === '1') setDialog('import')
    // The parameters were used once. Remove them, so using the same link again works.
    if (q0 !== null || topic || params.get('import')) window.history.replaceState(null, '', window.location.pathname)
  }, [params])

  useEffect(() => {
    void fetch('/api/lists/owners')
      .then((r) => r.json())
      .then((d) => d.owners && setOwnerInfo({ owners: d.owners, me: d.me }))
      .catch(() => {})
  }, [])

  const loadLists = useCallback(async () => {
    try {
      const d = await (await fetch('/api/lists')).json()
      setLists(d.lists ?? [])
    } catch {
      /* the list choices stay as they were */
    }
  }, [])
  useEffect(() => {
    void loadLists()
  }, [loadLists])

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1)
      setSearch(q)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  /** The filters as query parameters. The export link uses the same ones. */
  const filterParams = useMemo(() => {
    const p = new URLSearchParams()
    p.set('status', view)
    if (search) p.set('q', search)
    if (filters.owners.length) p.set('owners', filters.owners.join(','))
    if (filters.tags.length) p.set('tags', filters.tags.join(','))
    if (filters.topics.length) p.set('topics', filters.topics.join(','))
    if (filters.activity.length) p.set('activity', filters.activity.join(','))
    if (filters.listId) p.set('listId', filters.listId)
    return p
  }, [view, search, filters])

  const requestNo = useRef(0)
  const load = useCallback(async () => {
    const mine = ++requestNo.current
    const p = new URLSearchParams(filterParams)
    p.set('sort', sort)
    p.set('dir', dir)
    p.set('page', String(page))
    p.set('pageSize', String(pageSize))
    try {
      const res = await fetch(`/api/contacts/all?${p}`)
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? 'Could not load the contacts.')
      if (mine !== requestNo.current) return // a newer request is on its way
      setData(d)
      setError('')
    } catch (err) {
      if (mine === requestNo.current) setError(err instanceof Error ? err.message : 'Could not load the contacts.')
    } finally {
      if (mine === requestNo.current) setLoading(false)
    }
  }, [filterParams, sort, dir, page, pageSize])

  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])

  // A different set of rows means the old ticks no longer describe what is on screen.
  useEffect(() => setSelected(new Set()), [filterParams, sort, dir, page, pageSize])

  const rows = data?.contacts ?? []
  const total = data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const me = data?.me ?? ownerInfo?.me ?? { id: '', role: 'user' as const }
  const viewDef = VIEWS.find((v) => v.id === view)!
  const active = activeFilterCount(filters) + (search ? 1 : 0)

  function patchFilters(patch: Partial<ContactFilters>) {
    setPage(1)
    setFilters((f) => ({ ...f, ...patch }))
  }
  function clearFilters() {
    setPage(1)
    setFilters(NO_CONTACT_FILTERS)
    setQ('')
    setSearch('')
    setSearchOpen(false)
  }

  const picked = rows.filter((r) => selected.has(r.id))
  const pickedDetached = picked.filter((r) => r.detached)
  const topicChoices = cats.categories

  async function post(url: string, body: unknown, method = 'POST') {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json()
    if (!res.ok) throw new Error(d.error ?? 'Something went wrong.')
    return d
  }

  async function action(fn: () => Promise<string>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setNotice(await fn())
      setSelected(new Set())
      await Promise.all([load(), loadLists(), cats.reload()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const addToList = (list: ContactListSummary) =>
    action(async () => {
      const d = await post('/api/lists/contacts/bulk', { action: 'add', listId: list.id, contactIds: picked.map((r) => r.id) })
      return (
        `Added ${d.report.added} contact${d.report.added === 1 ? '' : 's'} to "${list.name}"` +
        (d.report.skippedDuplicate ? `; ${d.report.skippedDuplicate} were already in it` : '') +
        '.'
      )
    })

  const changeTopic = (kind: 'add' | 'remove', topic: { id: string; name: string }) =>
    action(async () => {
      // A topic is set per list, so the ticked contacts are sent one list at a time.
      const byList = new Map<string, string[]>()
      for (const r of picked) byList.set(r.contactListId, [...(byList.get(r.contactListId) ?? []), r.id])
      for (const [listId, contactIds] of byList) {
        await post('/api/categories/assign', { listId, contactIds, ...(kind === 'add' ? { add: [topic.id] } : { remove: [topic.id] }) })
      }
      return `${kind === 'add' ? 'Added' : 'Removed'} the topic "${topic.name}" ${kind === 'add' ? 'to' : 'from'} ${picked.length} contact${picked.length === 1 ? '' : 's'}.`
    })

  const deleteDetached = () => {
    if (
      !confirm(
        `Permanently delete ${pickedDetached.length} contact${pickedDetached.length === 1 ? '' : 's'} that ${pickedDetached.length === 1 ? 'is' : 'are'} not in any list? This cannot be undone.`,
      )
    )
      return
    return action(async () => {
      const d = await post('/api/contacts/all', { ids: pickedDetached.map((r) => r.id) }, 'DELETE')
      return `Deleted ${d.deleted} contact${d.deleted === 1 ? '' : 's'}.`
    })
  }

  const countFor = (id: AllContactsStatus) => data?.totals[id]
  const emptyText =
    active > 0 || view !== 'all'
      ? 'No contacts match these filters.'
      : 'No contacts yet. Choose Add New, then Import contacts, to add some.'

  const title = (
    <Menu
      ariaLabel="Choose which contacts to show"
      className="flex items-center gap-2 text-zc-title"
      label={
        <>
          {viewDef.title}
          <Caret size={9} />
        </>
      }
    >
      {(close) => (
        <>
          <MenuHeading>View</MenuHeading>
          {VIEWS.map((v) => (
            <MenuItem
              key={v.id}
              onClick={() => {
                setPage(1)
                setView(v.id)
                close()
              }}
            >
              <span className="flex justify-between gap-6">
                <span>
                  {view === v.id ? '✓ ' : ''}
                  {v.label}
                </span>
                <span className="text-zc-muted">{(countFor(v.id) ?? 0).toLocaleString('en-IN')}</span>
              </span>
            </MenuItem>
          ))}
        </>
      )}
    </Menu>
  )

  const actions = (
    <>
      <Menu
        align="right"
        ariaLabel="Add new"
        className={zButtonClass('primary', 'pr-3.5')}
        label={
          <>
            Add New <Caret size={9} />
          </>
        }
      >
        {(close) => (
          <>
            <MenuItem onClick={() => { setDialog('add'); close() }}>Add a contact</MenuItem>
            <MenuItem onClick={() => { setDialog('import'); close() }}>Import contacts</MenuItem>
            <MenuItem onClick={() => { setDialog('list'); close() }}>Create list</MenuItem>
          </>
        )}
      </Menu>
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
            <MenuItem href={`/api/contacts/export?${filterParams}`} onClick={close}>
              Export contacts{active > 0 || view !== 'all' ? ' (current filters)' : ''}
            </MenuItem>
            <MenuItem to="/contacts/lists" onClick={close}>Manage lists</MenuItem>
            <MenuItem to="/contacts/topics" onClick={close}>Manage topics</MenuItem>
            <MenuItem to="/suppression" onClick={close}>Do-not-send list</MenuItem>
          </>
        )}
      </Menu>
    </>
  )

  return (
    <div>
      <PageHeader crumbs={[{ label: 'Contacts', href: '/contacts' }, { label: 'All Contacts' }]} title={title} titleText="All Contacts" titleSize={20} actions={actions} />

      {data && (
        <dl className="grid grid-cols-2 gap-3 border-b border-zc-hairline bg-gradient-to-r from-ice-50 to-white px-5 py-4 sm:grid-cols-4" aria-label="Contact summary">
          {[
            ['Total contacts', data.totals.all, 'text-brand-700'],
            ['Active', Math.max(0, data.totals.all - data.totals.unsubscribed - data.totals.invalid), 'text-leaf-700'],
            ['Unsubscribed', data.totals.unsubscribed, 'text-amber-700'],
            ['Invalid address', data.totals.invalid, 'text-red-700'],
          ].map(([label, n, tone]) => (
            <div key={label as string} className="rounded-xl border border-zc-hairline bg-white px-4 py-2.5">
              <dd className={`tabular text-[22px] leading-tight font-extrabold tracking-tight ${tone}`}>{(n as number).toLocaleString('en-IN')}</dd>
              <dt className="text-xs font-medium text-zc-muted">{label}</dt>
            </div>
          ))}
        </dl>
      )}

      <div className="flex flex-col lg:min-h-[calc(100vh-130px)] lg:flex-row">
        <button
          type="button"
          className="mx-5 mt-3 rounded-lg border border-zc-line px-3 py-2 text-left text-[14px] lg:hidden"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((s) => !s)}
        >
          Filters{active ? ` (${active})` : ''}
        </button>
        <aside className={`${showFilters ? 'block' : 'hidden'} w-full shrink-0 border-[#f4f4f4] px-5 pt-[22px] pb-8 lg:block lg:w-[300px] lg:border-r`}>
          <ContactFilterPanel
            filters={filters}
            onChange={patchFilters}
            onClear={clearFilters}
            owners={data?.facets.owners ?? []}
            tags={data?.facets.tags ?? []}
            topics={topicChoices}
            lists={lists}
            meId={me.id}
          />
        </aside>

        <section className="min-w-0 flex-1 px-5 pt-[19px] pb-10 lg:px-[22px]">
          {error && (
            <div className="mb-4">
              <Alert tone="error">{error}</Alert>
            </div>
          )}
          {notice && (
            <div className="mb-4">
              <Alert tone="success">{notice}</Alert>
            </div>
          )}

          <div className="mb-[21px] flex min-h-9 flex-wrap items-center gap-[21px] lg:pr-5">
            <div className="mr-auto flex flex-wrap items-center gap-2.5">
              {selected.size > 0 && (
                <>
                  <span className="text-[14px] font-bold">{selected.size} selected</span>
                  <Menu
                    ariaLabel="Add selected contacts to a list"
                    menuClassName="max-h-72 overflow-auto"
                    className={zButtonClass('outline', 'pr-3')}
                    label={
                      <>
                        Add to list <Caret size={10} />
                      </>
                    }
                  >
                    {(close) => (
                      <>
                        {lists.length === 0 && <p className="px-4 py-2 text-[13px] text-zc-muted">No lists yet.</p>}
                        {lists.map((l) => (
                          <MenuItem key={l.id} disabled={busy} onClick={() => { close(); void addToList(l) }}>
                            {l.name}
                          </MenuItem>
                        ))}
                      </>
                    )}
                  </Menu>
                  {(['add', 'remove'] as const).map((kind) => (
                    <Menu
                      key={kind}
                      ariaLabel={kind === 'add' ? 'Add a topic to selected contacts' : 'Remove a topic from selected contacts'}
                      menuClassName="max-h-72 overflow-auto"
                      className={zButtonClass('outline', 'pr-3')}
                      label={
                        <>
                          {kind === 'add' ? 'Add topic' : 'Remove topic'} <Caret size={10} />
                        </>
                      }
                    >
                      {(close) => (
                        <>
                          {topicChoices.length === 0 && <p className="px-4 py-2 text-[13px] text-zc-muted">No topics yet.</p>}
                          {topicChoices.map((t) => (
                            <MenuItem key={t.id} disabled={busy} onClick={() => { close(); void changeTopic(kind, t) }}>
                              {t.name}
                            </MenuItem>
                          ))}
                        </>
                      )}
                    </Menu>
                  ))}
                  {pickedDetached.length > 0 && (
                    <ZButton variant="danger" disabled={busy} onClick={() => void deleteDetached()}>
                      Delete {pickedDetached.length} not in a list
                    </ZButton>
                  )}
                  <button type="button" className="text-[14px] text-zc-link hover:underline" onClick={() => setSelected(new Set())}>
                    Clear
                  </button>
                </>
              )}
            </div>

            {searchOpen || q ? (
              <input
                autoFocus
                aria-label="Search contacts"
                placeholder="Search email or any detail…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onBlur={() => !q && setSearchOpen(false)}
                className="h-9 w-full rounded-lg border border-zc-line px-3 text-[14px] text-zc-text placeholder:text-zc-muted focus:border-zc-orange sm:w-[260px]"
              />
            ) : (
              <button type="button" aria-label="Search contacts" title="Search contacts" className={TOOL_BOX} onClick={() => setSearchOpen(true)}>
                <ZIcon d={ZP.search} size={20} />
              </button>
            )}

            <Menu align="right" ariaLabel="Display settings" menuClassName="w-64" className={TOOL_BOX} label={<PersonGearIcon size={22} />}>
              {() => (
                <div className="space-y-3 px-4 py-3 text-[14px]">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input type="checkbox" className="zc-check mt-0.5" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
                    <span>
                      Show full email addresses
                      <span className="block text-[12px] text-zc-muted">Addresses are partly hidden until you tick this.</span>
                    </span>
                  </label>
                  <div>
                    <p className="mb-1.5 text-[12px] tracking-wide text-zc-muted uppercase">Rows per page</p>
                    <div className="flex gap-4">
                      {[25, 50, 100].map((n) => (
                        <label key={n} className="flex cursor-pointer items-center gap-1.5">
                          <input type="radio" name="rows-per-page" className="zc-check" checked={pageSize === n} onChange={() => savePageSize(n)} />
                          {n}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </Menu>

            <Menu align="right" ariaLabel="Choose columns" menuClassName="w-60" className={TOOL_BOX} label={<ZIcon d={ZP.sliders} size={20} />}>
              {() => (
                <div className="px-4 py-3 text-[14px]">
                  <p className="mb-2 text-[12px] tracking-wide text-zc-muted uppercase">Columns</p>
                  <div className="space-y-2">
                    {COLUMNS.map((c) => (
                      <label key={c.id} className={`flex items-center gap-2.5 ${c.fixed ? 'opacity-60' : 'cursor-pointer'}`}>
                        <input
                          type="checkbox"
                          className="zc-check"
                          disabled={c.fixed}
                          checked={c.fixed || columns.includes(c.id)}
                          onChange={(e) => saveColumns(e.target.checked ? [...columns, c.id] : columns.filter((x) => x !== c.id))}
                        />
                        {c.label}
                      </label>
                    ))}
                  </div>
                  <button type="button" className="mt-3 text-[13px] text-zc-link hover:underline" onClick={() => saveColumns(DEFAULT_COLUMNS)}>
                    Reset to default
                  </button>
                </div>
              )}
            </Menu>
          </div>

          <div className="rounded-lg border border-zc-line-2 bg-white">
            <ContactsTable
              rows={rows}
              columns={columns}
              sort={sort}
              dir={dir}
              onSort={(k, d) => {
                setPage(1)
                setSort(k)
                setDir(d)
              }}
              selected={selected}
              onSelect={setSelected}
              reveal={reveal}
              loading={loading}
              topics={cats.categories}
              emptyText={emptyText}
            />
            {total > 0 && <Pager page={Math.min(page, pages)} pages={pages} total={total} pageSize={pageSize} onPage={setPage} noun={total === 1 ? 'contact' : 'contacts'} />}
          </div>
        </section>
      </div>

      {dialog === 'add' && (
        <AddContactModal
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDialog(null)
            setNotice(m)
            void Promise.all([load(), loadLists()])
          }}
        />
      )}
      {(dialog === 'import' || dialog === 'list') && ownerInfo && (
        <ListFormModal
          mode="create"
          initialSource={dialog === 'import' ? 'import' : 'empty'}
          owners={ownerInfo.owners}
          me={ownerInfo.me}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDialog(null)
            setNotice(m)
            void Promise.all([load(), loadLists()])
          }}
        />
      )}
    </div>
  )
}

export default function AllContactsPage() {
  return (
    <Suspense fallback={null}>
      <ContactsInner />
    </Suspense>
  )
}
