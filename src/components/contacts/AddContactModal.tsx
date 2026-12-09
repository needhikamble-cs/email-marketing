'use client'

import { useEffect, useState } from 'react'

import { CategoryPicker, useCategories } from '@/components/categories/CategoryPicker'
import { Modal } from '@/components/lists/Modal'
import { Alert, Button, Field, Spinner, inputClass } from '@/components/ui'
import type { ContactListSummary } from '@/lib/lists'

/** Adds one contact to an existing list. The fields are that list's own columns. */
export function AddContactModal({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const [lists, setLists] = useState<ContactListSummary[] | null>(null)
  const [listId, setListId] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cats = useCategories()

  useEffect(() => {
    void fetch('/api/lists')
      .then((r) => r.json())
      .then((d) => {
        const all: ContactListSummary[] = (d.lists ?? []).slice().sort((a: ContactListSummary, b: ContactListSummary) => a.name.localeCompare(b.name))
        setLists(all)
        if (all.length === 1) setListId(all[0].id)
      })
      .catch(() => setError('Could not load your lists.'))
  }, [])

  const list = lists?.find((l) => l.id === listId)

  async function save() {
    if (!list) return setError('Choose the list this contact belongs to.')
    const email = (values[list.emailColumn] ?? '').trim()
    if (!email) return setError(`Enter the email address (${list.emailColumn}).`)
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/lists/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listId: list.id, values, categoryIds: topicIds }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not add the contact.')
      onDone(`Added ${email} to "${list.name}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the contact.')
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Add a contact"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !list}>
            {busy && <Spinner />} Add contact
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {lists === null ? (
          <p className="flex items-center gap-2 text-sm text-ink-500">
            <Spinner /> Loading lists…
          </p>
        ) : lists.length === 0 ? (
          <p className="text-sm text-ink-500">There are no lists yet. Create a list first, then add contacts to it.</p>
        ) : (
          <>
            <Field label="Add to list">
              <select
                className={inputClass}
                value={listId}
                onChange={(e) => {
                  setListId(e.target.value)
                  setValues({})
                }}
              >
                <option value="">— choose a list —</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            {list && (
              <div className="grid gap-3 sm:grid-cols-2">
                {[list.emailColumn, ...list.headers.filter((h) => h !== list.emailColumn)].map((h) => (
                  <Field key={h} label={h === list.emailColumn ? `${h} (email, required)` : h}>
                    <input
                      className={inputClass}
                      value={values[h] ?? ''}
                      type={h === list.emailColumn ? 'email' : 'text'}
                      onChange={(e) => setValues((v) => ({ ...v, [h]: e.target.value }))}
                    />
                  </Field>
                ))}
              </div>
            )}
            {list && cats.categories.length > 0 && (
              <div>
                <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Topics (optional)</span>
                <CategoryPicker categories={cats.categories} value={topicIds} onChange={setTopicIds} />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
