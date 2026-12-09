'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import {
  CategoryBadges,
  CategoryPicker,
  createCategoryRequest,
  useCategories,
} from '@/components/categories/CategoryPicker'
import { AddExistingDialog, CopyToDialog, ImportContactsDialog } from '@/components/lists/ListDetailDialogs'
import { ListFormModal } from '@/components/lists/ListFormModal'
import { formatCreated } from '@/lib/listFilters'
import type { ListRow, OwnerOption } from '@/lib/listsManage'
import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import { UNCATEGORISED } from '@/lib/categoryConstants'
import type { ContactList, ContactListSummary, PublicContact } from '@/lib/lists'

const PAGE_SIZE = 50

export default function ListDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [list, setList] = useState<ContactList | null>(null)
  const [contacts, setContacts] = useState<PublicContact[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [onlyInvalid, setOnlyInvalid] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  /** null = closed; otherwise the contact being edited, or {} for a new one. */
  const [editing, setEditing] = useState<{
    id?: string
    values: Record<string, string>
    categoryIds: string[]
  } | null>(null)
  const [saving, setSaving] = useState(false)

  const cats = useCategories()

  // Arriving from All Contacts with ?q=<address> shows that contact straight away.
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('q')
    if (initial) {
      setQ(initial)
      setSearch(initial)
    }
  }, [])
  const [catFilter, setCatFilter] = useState<string[]>([])
  /** Contact ids ticked on this page. `allInList` = "every contact in the list" (not just this page). */
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [allInList, setAllInList] = useState(false)
  const [bulkAdd, setBulkAdd] = useState<string[]>([])
  const [bulkRemove, setBulkRemove] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)

  const [info, setInfo] = useState<ListRow | null>(null)
  const [owners, setOwners] = useState<OwnerOption[]>([])
  const [me, setMe] = useState<{ id: string; role: 'admin' | 'user' }>({ id: '', role: 'user' })
  const [allLists, setAllLists] = useState<ContactListSummary[]>([])
  const [dialog, setDialog] = useState<null | 'edit' | 'import' | 'add' | 'copy'>(null)

  useEffect(() => {
    void (async () => {
      try {
        const [o, l] = await Promise.all([fetch('/api/lists/owners'), fetch('/api/lists')])
        const od = await o.json()
        const ld = await l.json()
        if (o.ok) {
          setOwners(od.owners)
          setMe(od.me)
        }
        if (l.ok) setAllLists(ld.lists ?? [])
      } catch {
        // The page still works without these; the dialogs that need them show their own message.
      }
    })()
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        listId: id,
        q: search,
        page: String(page),
        pageSize: String(PAGE_SIZE),
        filter: onlyInvalid ? 'invalid' : 'all',
        categories: catFilter.join(','),
      })
      const res = await fetch(`/api/lists/contacts?${params}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load this list.')
      setList(data.list)
      setContacts(data.contacts)
      setTotal(data.total)
      if (data.info) setInfo(data.info)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this list.')
    } finally {
      setLoading(false)
    }
  }, [id, search, page, onlyInvalid, catFilter])

  // Ticks belong to the page they were made on.
  useEffect(() => {
    setPicked(new Set())
    setAllInList(false)
  }, [search, page, onlyInvalid, catFilter])

  useEffect(() => {
    void load()
  }, [load])

  // Search as you type, but not on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1)
      setSearch(q)
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  async function save() {
    if (!editing || !list) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/lists/contacts', {
        method: editing.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listId: list.id,
          id: editing.id,
          values: editing.values,
          categoryIds: editing.categoryIds,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save the contact.')
      setNotice(editing.id ? 'Contact updated.' : 'Contact added.')
      setEditing(null)
      void load()
      void cats.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the contact.')
    } finally {
      setSaving(false)
    }
  }

  async function remove(c: PublicContact) {
    if (!list || !confirm(`Remove ${c.email} from this list?`)) return
    setError('')
    const res = await fetch(
      `/api/lists/contacts?listId=${encodeURIComponent(list.id)}&id=${encodeURIComponent(c.id)}`,
      { method: 'DELETE' },
    )
    if (!res.ok) setError((await res.json()).error ?? 'Could not remove the contact.')
    else {
      setNotice('Contact removed.')
      void load()
      void cats.reload()
    }
  }

  async function applyBulk() {
    if (!list || (bulkAdd.length === 0 && bulkRemove.length === 0)) return
    const count = allInList ? total : picked.size
    const what = allInList ? `all ${total.toLocaleString('en-IN')} contacts in this list` : `${count} selected contact${count === 1 ? '' : 's'}`
    if (allInList && !confirm(`Change topics on ${what}?`)) return
    setBulkBusy(true)
    setError('')
    try {
      const res = await fetch('/api/categories/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listId: list.id,
          contactIds: allInList ? undefined : [...picked],
          add: bulkAdd,
          remove: bulkRemove,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not update the topics.')
      setNotice(`Topics updated on ${data.matched.toLocaleString('en-IN')} contact${data.matched === 1 ? '' : 's'}.`)
      setBulkAdd([])
      setBulkRemove([])
      setPicked(new Set())
      setAllInList(false)
      void load()
      void cats.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the topics.')
    } finally {
      setBulkBusy(false)
    }
  }

  async function removeSelected() {
    if (!list) return
    const count = allInList ? total : picked.size
    if (
      !confirm(
        `Remove ${allInList ? `all ${total.toLocaleString('en-IN')} contacts` : `${count} contact${count === 1 ? '' : 's'}`} from "${list.name}"? They stay in any other list they belong to.`,
      )
    )
      return
    setBulkBusy(true)
    setError('')
    try {
      const res = await fetch('/api/lists/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', listId: list.id, ids: allInList ? undefined : [...picked] }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not remove the contacts.')
      setNotice(`Removed ${data.removed.toLocaleString('en-IN')} contact${data.removed === 1 ? '' : 's'} from this list.`)
      setPicked(new Set())
      setAllInList(false)
      void load()
      void cats.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the contacts.')
    } finally {
      setBulkBusy(false)
    }
  }

  function dialogDone(message: string) {
    setDialog(null)
    setNotice(message)
    void load()
    void cats.reload()
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageAllPicked = contacts.length > 0 && contacts.every((c) => picked.has(c.id))
  const bulkOpen = picked.size > 0 || allInList

  return (
    <div className="space-y-6">
      <div>
        <Link href="/contacts/lists" className="text-sm text-brand-700 hover:underline">
          ← All lists
        </Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-serif text-2xl text-brand-700">{list?.name ?? 'Contact list'}</h1>
          {info && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!info.canEdit} onClick={() => setDialog('edit')}>
                Edit list
              </Button>
              <Button variant="secondary" disabled={!info.canEdit} onClick={() => setDialog('import')}>
                Import contacts
              </Button>
              <Button variant="secondary" disabled={!info.canEdit} onClick={() => setDialog('add')}>
                Add from existing
              </Button>
            </div>
          )}
        </div>
        {list && (
          <p className="mt-1 text-sm text-ink-500">
            Email column: <strong>{list.emailColumn}</strong> · {list.headers.length} columns
          </p>
        )}
      </div>

      {info && (
        <dl className="grid gap-x-6 gap-y-3 border border-hairline bg-white px-4 py-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-4">
            <dt className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Description</dt>
            <dd className="text-ink-700">{info.description || <span className="text-ink-400">No description</span>}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Owner</dt>
            <dd>{info.ownerName}{info.ownerId === me.id ? ' (you)' : ''}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Total contacts</dt>
            <dd>{info.contactCount.toLocaleString('en-IN')}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Created on</dt>
            <dd>{formatCreated(info.createdAt).date} {formatCreated(info.createdAt).time}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Last updated</dt>
            <dd>{formatCreated(info.updatedAt).date} {formatCreated(info.updatedAt).time}</dd>
          </div>
          {info.tags.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs font-semibold tracking-wide text-ink-400 uppercase">Tags</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {info.tags.map((t) => (
                  <span key={t} className="rounded bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{t}</span>
                ))}
              </dd>
            </div>
          )}
        </dl>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {list && editing && (
        <Card title={editing.id ? 'Edit contact' : 'Add contact'}>
          <div className="grid gap-4 sm:grid-cols-2">
            {list.headers.map((h) => (
              <Field key={h} label={h === list.emailColumn ? `${h} (email, required)` : h}>
                <input
                  className={inputClass}
                  value={editing.values[h] ?? ''}
                  onChange={(e) =>
                    setEditing({ ...editing, values: { ...editing.values, [h]: e.target.value } })
                  }
                />
              </Field>
            ))}
          </div>
          <div className="mt-4">
            <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
              Topics
            </span>
            <CategoryPicker
              categories={cats.categories}
              value={editing.categoryIds}
              onChange={(ids) => setEditing({ ...editing, categoryIds: ids })}
              onCreate={async (name) => {
                const c = await createCategoryRequest(name)
                await cats.reload()
                setEditing((e) => (e ? { ...e, categoryIds: [...e.categoryIds, c.id] } : e))
              }}
            />
          </div>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => void save()} disabled={saving}>
              {saving && <Spinner />} Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </Card>
      )}

      <Card
        title={`${total.toLocaleString('en-IN')} contact${total === 1 ? '' : 's'}${search || onlyInvalid || catFilter.length ? ' found' : ''}`}
        actions={
          list && (
            <>
              <Button variant="secondary" onClick={() => setEditing({ values: {}, categoryIds: [] })}>
                Add contact
              </Button>
              <a
                className="inline-flex items-center rounded border border-brand-700 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                href={`/api/lists/export?id=${encodeURIComponent(list.id)}`}
              >
                Export CSV
              </a>
            </>
          )
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <input
            className={`${inputClass} max-w-sm`}
            placeholder="Search name, email, any column…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input
              type="checkbox"
              checked={onlyInvalid}
              onChange={(e) => {
                setPage(1)
                setOnlyInvalid(e.target.checked)
              }}
            />
            Only invalid addresses
          </label>
          {loading && <Spinner className="text-ink-400" />}
        </div>

        <div className="mb-4">
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
            Filter by topic
          </span>
          <CategoryPicker
            categories={cats.categories}
            value={catFilter}
            onChange={(ids) => {
              setPage(1)
              setCatFilter(ids)
            }}
            extra={{ id: UNCATEGORISED, label: 'No topic' }}
          />
        </div>

        {bulkOpen && list && (
          <div className="mb-4 space-y-3 border border-brand-200 bg-brand-50 px-4 py-3 text-sm">
            <p className="font-semibold text-brand-900">
              {allInList
                ? `All ${total.toLocaleString('en-IN')} contacts in this list selected`
                : `${picked.size} contact${picked.size === 1 ? '' : 's'} selected`}
              {!allInList && pageAllPicked && total > contacts.length && !search && !onlyInvalid && catFilter.length === 0 && (
                <button type="button" className="ml-3 font-semibold text-brand-700 underline" onClick={() => setAllInList(true)}>
                  Select all {total.toLocaleString('en-IN')}
                </button>
              )}
              <button
                type="button"
                className="ml-3 font-normal text-ink-500 underline"
                onClick={() => {
                  setPicked(new Set())
                  setAllInList(false)
                }}
              >
                Clear
              </button>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Add topics</span>
                <CategoryPicker categories={cats.categories} value={bulkAdd} onChange={setBulkAdd} />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Remove topics</span>
                <CategoryPicker categories={cats.categories} value={bulkRemove} onChange={setBulkRemove} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => void applyBulk()}
                disabled={bulkBusy || (bulkAdd.length === 0 && bulkRemove.length === 0)}
              >
                {bulkBusy && <Spinner />} Apply
              </Button>
              {!allInList && (
                <Button variant="secondary" onClick={() => setDialog('copy')}>
                  Copy to another list
                </Button>
              )}
              <Button variant="danger" disabled={bulkBusy || !info?.canEdit} onClick={() => void removeSelected()}>
                Remove from this list
              </Button>
            </div>
          </div>
        )}

        {list && (
          <div className="overflow-x-auto border border-hairline">
            <table className="w-full text-sm">
              <thead className="bg-shell">
                <tr className="text-left">
                  <th className="w-8 px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label="Select all contacts on this page"
                      checked={pageAllPicked}
                      onChange={(e) => {
                        setAllInList(false)
                        setPicked(e.target.checked ? new Set(contacts.map((c) => c.id)) : new Set())
                      }}
                    />
                  </th>
                  {list.headers.map((h) => (
                    <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                  <th className="px-3 py-2 font-semibold whitespace-nowrap">Topics</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.id} className="border-t border-hairline">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${c.email}`}
                        checked={allInList || picked.has(c.id)}
                        disabled={allInList}
                        onChange={(e) => {
                          const next = new Set(picked)
                          if (e.target.checked) next.add(c.id)
                          else next.delete(c.id)
                          setPicked(next)
                        }}
                      />
                    </td>
                    {list.headers.map((h) => (
                      <td key={h} className="px-3 py-2 text-ink-700">
                        {c.values[h]}
                        {h === list.emailColumn && !c.valid && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
                            invalid
                          </span>
                        )}
                        {h === list.emailColumn && c.suppressed && (
                          <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-800">
                            {c.unsubscribed ? 'unsubscribed' : 'do-not-send'}
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      <CategoryBadges ids={c.categoryIds} categories={cats.categories} />
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <Button variant="ghost" onClick={() => setEditing({ id: c.id, values: { ...c.values }, categoryIds: [...c.categoryIds] })}>
                        Edit
                      </Button>
                      <Button variant="ghost" onClick={() => void remove(c)}>
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && contacts.length === 0 && (
                  <tr>
                    <td className="px-3 py-6 text-center text-ink-400" colSpan={list.headers.length + 3}>
                      No contacts match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <div className="mt-4 flex items-center gap-3 text-sm">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span className="text-ink-500">
              Page {page} of {pages}
            </span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        )}
        <p className="mt-4 text-xs text-ink-400">
          Contains client email addresses. Treat as confidential. Invalid addresses are kept for you
          to fix, but are never sent to. Do-not-send addresses are skipped at send time.
        </p>
      </Card>

      {list && dialog === 'edit' && info && (
        <ListFormModal mode="edit" list={info} owners={owners} me={me} onClose={() => setDialog(null)} onDone={dialogDone} />
      )}
      {list && dialog === 'import' && <ImportContactsDialog listId={list.id} listName={list.name} onClose={() => setDialog(null)} onDone={dialogDone} />}
      {list && dialog === 'add' && <AddExistingDialog listId={list.id} listName={list.name} onClose={() => setDialog(null)} onDone={dialogDone} />}
      {list && dialog === 'copy' && (
        <CopyToDialog
          listId={list.id}
          contactIds={[...picked]}
          lists={allLists}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            dialogDone(m)
            setPicked(new Set())
          }}
        />
      )}
    </div>
  )
}
