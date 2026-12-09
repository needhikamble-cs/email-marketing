'use client'

import { useCallback, useEffect, useState } from 'react'

import { Alert, Button, Spinner, inputClass } from '@/components/ui'
import type { AllContactRow } from '@/lib/allContacts'
import type { ContactListSummary, MembershipReport } from '@/lib/lists'

import { ImportPicker, type PickedSheet } from './ImportPicker'
import { Modal } from './Modal'

export function reportText(r: MembershipReport, name?: string) {
  return (
    `Added ${r.added.toLocaleString('en-IN')} contact${r.added === 1 ? '' : 's'}${name ? ` to "${name}"` : ''}` +
    (r.skippedDuplicate ? `, ${r.skippedDuplicate} already in the list skipped` : '') +
    (r.skippedBlankEmail ? `, ${r.skippedBlankEmail} without email skipped` : '') +
    (r.invalid ? `, ${r.invalid} flagged as invalid` : '') +
    (r.addedColumns.length ? `. New columns added: ${r.addedColumns.join(', ')}` : '') +
    '.'
  )
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await res.json()
  if (!res.ok) throw new Error(d.error ?? 'Something went wrong.')
  return d
}

/** Upload a spreadsheet and append its rows to this list. Columns are matched by name. */
export function ImportContactsDialog({ listId, listName, onClose, onDone }: { listId: string; listName: string; onClose: () => void; onDone: (message: string) => void }) {
  const [sheet, setSheet] = useState<PickedSheet | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Modal
      wide
      title={`Import contacts into "${listName}"`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !sheet || !sheet.emailColumn}
            onClick={async () => {
              if (!sheet) return
              setBusy(true)
              setError('')
              try {
                const d = await postJson('/api/lists/import', {
                  listId,
                  headers: sheet.headers,
                  rows: sheet.rows,
                  emailColumn: sheet.emailColumn,
                  categoryIds: sheet.categoryIds,
                })
                onDone(reportText(d.report, listName))
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not import.')
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />} Import
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-ink-500">Columns are matched by name. Addresses already in this list are skipped, and columns that are new to the list are added.</p>
        <ImportPicker onChange={setSheet} />
      </div>
    </Modal>
  )
}

/** Search all contacts (any list, or not in any list) and add copies of the chosen ones to this list. */
export function AddExistingDialog({ listId, listName, onClose, onDone }: { listId: string; listName: string; onClose: () => void; onDone: (message: string) => void }) {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<AllContactRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setSearch(q), 300)
    return () => clearTimeout(t)
  }, [q])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/contacts/all?${new URLSearchParams({ q: search, pageSize: '30' })}`)
      const d = await res.json()
      if (!res.ok) throw new Error(d.error ?? 'Could not search.')
      // Contacts already in this list are not offered.
      setRows((d.contacts as AllContactRow[]).filter((r) => r.listId !== listId))
      setTotal(d.total)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not search.')
    } finally {
      setLoading(false)
    }
  }, [search, listId])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <Modal
      wide
      title={`Add existing contacts to "${listName}"`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || picked.size === 0}
            onClick={async () => {
              setBusy(true)
              setError('')
              try {
                const d = await postJson('/api/lists/contacts/bulk', { action: 'add', listId, contactIds: [...picked] })
                onDone(reportText(d.report, listName))
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not add.')
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />} Add {picked.size || ''} contact{picked.size === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <input className={inputClass} placeholder="Search by email or any detail…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <p className="text-xs text-ink-500">
          Showing contacts from your other lists and contacts that are not in any list. Each list keeps its own copy, so changing one does not change the other.
          {total > rows.length ? ' Narrow the search to see more.' : ''}
        </p>
        <div className="max-h-72 overflow-auto border border-hairline">
          {loading ? (
            <p className="flex items-center gap-2 p-3 text-sm text-ink-500">
              <Spinner /> Searching…
            </p>
          ) : rows.length === 0 ? (
            <p className="p-3 text-sm text-ink-500">No matching contacts outside this list.</p>
          ) : (
            <ul className="divide-y divide-hairline text-sm">
              {rows.map((r) => (
                <li key={r.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-shell">
                    <input
                      type="checkbox"
                      checked={picked.has(r.id)}
                      onChange={(e) => {
                        const next = new Set(picked)
                        if (e.target.checked) next.add(r.id)
                        else next.delete(r.id)
                        setPicked(next)
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.email}</span>
                      <span className="block truncate text-xs text-ink-500">{r.details}</span>
                    </span>
                    <span className="text-xs text-ink-400">{r.detached ? 'Not in any list' : r.listName}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  )
}

/** Copy the ticked contacts of this list into another list. */
export function CopyToDialog({
  listId,
  contactIds,
  lists,
  onClose,
  onDone,
}: {
  listId: string
  contactIds: string[]
  lists: ContactListSummary[]
  onClose: () => void
  onDone: (message: string) => void
}) {
  const options = lists.filter((l) => l.id !== listId)
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Modal
      title={`Copy ${contactIds.length} contact${contactIds.length === 1 ? '' : 's'} to another list`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !target}
            onClick={async () => {
              setBusy(true)
              setError('')
              try {
                const d = await postJson('/api/lists/contacts/bulk', { action: 'copy', listId, targetListId: target, ids: contactIds })
                onDone(reportText(d.report, options.find((l) => l.id === target)?.name))
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not copy.')
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner />} Copy
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        {options.length === 0 ? (
          <p className="text-sm text-ink-500">You have no other list to copy to. Create one on the Manage lists page first.</p>
        ) : (
          <select className={inputClass} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Copy to list">
            <option value="">— choose a list —</option>
            {options.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.contactCount})
              </option>
            ))}
          </select>
        )}
        <p className="text-xs text-ink-500">The contacts stay in this list too. Addresses already in the target list are skipped.</p>
      </div>
    </Modal>
  )
}
