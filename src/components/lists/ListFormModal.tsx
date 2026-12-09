'use client'

import { useEffect, useState } from 'react'

import { Alert, Button, Field, Spinner, inputClass } from '@/components/ui'
import type { ContactListSummary } from '@/lib/lists'
import type { ListRow, OwnerOption } from '@/lib/listsManage'
import { MAX_TAGS } from '@/lib/listFilters'

import { ImportPicker, type PickedSheet } from './ImportPicker'
import { Modal } from './Modal'

type Source = 'empty' | 'import' | 'copy'

/** Tag chips: type and press Enter (or comma) to add. */
export function TagInput({ value, onChange }: { value: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('')
  function add(raw: string) {
    const parts = raw.split(',').map((s) => s.trim()).filter(Boolean)
    if (parts.length === 0) return
    const next = [...value]
    for (const p of parts) if (!next.some((t) => t.toLowerCase() === p.toLowerCase()) && next.length < MAX_TAGS) next.push(p)
    onChange(next)
    setText('')
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 border border-hairline px-2 py-1.5">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
            {t}
            <button type="button" aria-label={`Remove tag ${t}`} className="text-brand-700 hover:text-red-700" onClick={() => onChange(value.filter((x) => x !== t))}>
              ×
            </button>
          </span>
        ))}
        <input
          className="min-w-32 flex-1 py-1 text-sm outline-none"
          placeholder={value.length === 0 ? 'Type a tag and press Enter' : ''}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              add(text)
            } else if (e.key === 'Backspace' && !text && value.length > 0) {
              onChange(value.slice(0, -1))
            }
          }}
          onBlur={() => add(text)}
        />
      </div>
      <p className="mt-1 text-xs text-ink-400">Up to {MAX_TAGS} tags. They help you find and group lists.</p>
    </div>
  )
}

/**
 * Create a list, or edit one. Create can start empty, from a spreadsheet, or by copying the
 * contacts of existing lists. Everything is saved to the database when the form is submitted.
 */
export function ListFormModal({
  mode,
  list,
  owners,
  me,
  onClose,
  onDone,
  initialSource = 'empty',
}: {
  mode: 'create' | 'edit'
  /** What a new list starts from: empty, a spreadsheet, or copied from other lists. */
  initialSource?: Source
  list?: ListRow
  owners: OwnerOption[]
  me: { id: string; role: 'admin' | 'user' }
  onClose: () => void
  onDone: (message: string) => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [description, setDescription] = useState(list?.description ?? '')
  const [ownerId, setOwnerId] = useState(list?.ownerId ?? me.id)
  const [tags, setTags] = useState<string[]>(list?.tags ?? [])
  const [source, setSource] = useState<Source>(initialSource)
  const [sheet, setSheet] = useState<PickedSheet | null>(null)
  const [existing, setExisting] = useState<ContactListSummary[]>([])
  const [copyFrom, setCopyFrom] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (mode !== 'create' || source !== 'copy' || existing.length > 0) return
    void fetch('/api/lists')
      .then((r) => r.json())
      .then((d) => setExisting(d.lists ?? []))
      .catch(() => setError('Could not load your lists.'))
  }, [mode, source, existing.length])

  // The signed-in person might not be in the owner list (for example the dev-bypass user): keep them selectable.
  const ownerChoices = owners.some((o) => o.id === ownerId) || !ownerId ? owners : [{ id: ownerId, name: 'Current owner' }, ...owners]
  const canPickOwner = me.role === 'admin' || mode === 'edit'

  async function submit() {
    setError('')
    if (!name.trim()) return setError('Give the list a name.')
    if (mode === 'create' && source === 'import' && !sheet) return setError('Choose a spreadsheet with at least one valid email address.')
    if (mode === 'create' && source === 'copy' && copyFrom.length === 0) return setError('Choose at least one list to copy contacts from.')
    setBusy(true)
    try {
      if (mode === 'edit' && list) {
        const res = await fetch('/api/lists', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: list.id,
            name,
            description,
            tags,
            ...(ownerId && ownerId !== list.ownerId ? { ownerId } : {}),
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Could not save the list.')
        onDone(`Saved "${name.trim()}".`)
        return
      }

      const res = await fetch('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          tags,
          ownerId: canPickOwner ? ownerId : undefined,
          ...(source === 'import' && sheet
            ? { headers: sheet.headers, emailColumn: sheet.emailColumn, rows: sheet.rows, sheetFilename: sheet.filename, categoryIds: sheet.categoryIds }
            : { allowEmpty: true }),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not create the list.')
      let added = data.report?.imported ?? 0
      if (source === 'copy') {
        for (const from of copyFrom) {
          const r = await fetch('/api/lists/contacts/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'add', listId: data.list.id, fromListId: from }),
          })
          const d = await r.json()
          if (!r.ok) throw new Error(`The list was created, but copying contacts failed: ${d.error ?? 'unknown error'}`)
          added += d.report.added
        }
      }
      onDone(`Created "${data.list.name}" with ${added.toLocaleString('en-IN')} contact${added === 1 ? '' : 's'}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={mode === 'create' ? 'Create list' : 'Edit list'}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy && <Spinner />} {mode === 'create' ? 'Create list' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="List name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Food industry clients" autoFocus />
        </Field>
        <Field label="List description">
          <textarea className={inputClass} rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this list for?" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="List owner">
            <select className={inputClass} value={ownerId} disabled={!canPickOwner} onChange={(e) => setOwnerId(e.target.value)}>
              {ownerChoices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.id === me.id ? ' (you)' : ''}
                </option>
              ))}
            </select>
            {!canPickOwner && <p className="mt-1 text-xs text-ink-400">Only an administrator can create a list for someone else.</p>}
          </Field>
          <div>
            <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Tags (optional)</span>
            <TagInput value={tags} onChange={setTags} />
          </div>
        </div>

        {mode === 'create' && (
          <fieldset className="space-y-3 border border-hairline px-4 py-3">
            <legend className="px-1 text-xs font-semibold tracking-wide text-ink-700 uppercase">Contacts</legend>
            {(
              [
                ['empty', 'Start with an empty list', 'Add contacts afterwards, one by one, by import, or from your other contacts.'],
                ['import', 'Import contacts from a spreadsheet', 'Upload an .xlsx or .csv file.'],
                ['copy', 'Copy contacts from existing lists', 'Everyone in the chosen lists is added here. The other lists are not changed.'],
              ] as [Source, string, string][]
            ).map(([v, title, help]) => (
              <label key={v} className="flex items-start gap-2 text-sm">
                <input type="radio" name="source" className="mt-1" checked={source === v} onChange={() => setSource(v)} />
                <span>
                  <span className="font-semibold text-ink-900">{title}</span>
                  <span className="block text-xs text-ink-500">{help}</span>
                </span>
              </label>
            ))}
            {source === 'import' && <ImportPicker onChange={setSheet} />}
            {source === 'copy' && (
              <div className="max-h-48 space-y-1 overflow-y-auto border border-hairline p-2">
                {existing.length === 0 && <p className="text-sm text-ink-400">No other lists yet.</p>}
                {existing.map((l) => (
                  <label key={l.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={copyFrom.includes(l.id)}
                      onChange={(e) => setCopyFrom((c) => (e.target.checked ? [...c, l.id] : c.filter((x) => x !== l.id)))}
                    />
                    {l.name} <span className="text-xs text-ink-400">({l.contactCount.toLocaleString('en-IN')})</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}
      </div>
    </Modal>
  )
}
