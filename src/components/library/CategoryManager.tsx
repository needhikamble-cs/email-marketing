'use client'

import { useState } from 'react'

import { Alert, Spinner, buttonClass, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { MAX_CATEGORY_NAME, type TemplateCategoryInfo } from '@/lib/templateCategories'

import { ConfirmDialog, Modal } from './kit'

/** Add, rename and delete template categories. Deleting never deletes templates: they become Uncategorised. */
export function CategoryManager({ categories, onClose, onChanged }: { categories: TemplateCategoryInfo[]; onClose: () => void; onChanged: () => void | Promise<void> }) {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null)
  const [removing, setRemoving] = useState<TemplateCategoryInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function call(init: RequestInit, url = '/api/template-categories') {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(url, init)
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Something went wrong.')
      await onChanged()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
      return false
    } finally {
      setBusy(false)
    }
  }
  const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  return (
    <>
      <Modal size="md" title="Manage categories" onClose={onClose} footer={<button type="button" className={buttonClass('primary')} onClick={onClose}>Done</button>}>
        <p className="mb-4 text-sm text-ink-500">Categories group your templates in the gallery. Deleting a category keeps its templates; they move to “Uncategorised”.</p>
        {error && <div className="mb-3"><Alert tone="error">{error}</Alert></div>}

        <form
          className="mb-4 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim()) return
            if (await call(json('POST', { name }))) setName('')
          }}
        >
          <input className={inputClass} aria-label="New category name" placeholder="New category, e.g. Compliance" maxLength={MAX_CATEGORY_NAME} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className={buttonClass('primary')} disabled={busy || !name.trim()}>
            {busy ? <Spinner /> : <ZIcon d={ZP.plus} size={16} strokeWidth={2.4} />} Add
          </button>
        </form>

        {categories.length === 0 ? (
          <p className="rounded-xl bg-ice-50 px-4 py-6 text-center text-sm text-ink-500">No categories yet. Add your first one above.</p>
        ) : (
          <ul className="divide-y divide-hairline rounded-xl border border-hairline">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-3 py-2.5">
                {editing?.id === c.id ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (await call(json('PATCH', { id: c.id, name: editing.value }))) setEditing(null)
                    }}
                  >
                    <input autoFocus className={`${inputClass} !py-1.5`} aria-label={`Rename ${c.name}`} maxLength={MAX_CATEGORY_NAME} value={editing.value} onChange={(e) => setEditing({ id: c.id, value: e.target.value })} />
                    <button type="submit" className={buttonClass('primary', '!px-3 !py-1.5')} disabled={busy || !editing.value.trim()}>Save</button>
                    <button type="button" className={buttonClass('secondary', '!px-3 !py-1.5')} onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-900" title={c.name}>{c.name}</span>
                    <span className="shrink-0 text-xs text-ink-400">{c.count} template{c.count === 1 ? '' : 's'}</span>
                    <button type="button" aria-label={`Rename ${c.name}`} title="Rename" className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100" onClick={() => { setError(''); setEditing({ id: c.id, value: c.name }) }}>
                      <ZIcon d={ZP.edit} size={16} />
                    </button>
                    <button type="button" aria-label={`Delete ${c.name}`} title="Delete" className="flex h-8 w-8 items-center justify-center rounded-full text-red-700 hover:bg-red-50" onClick={() => { setError(''); setRemoving(c) }}>
                      <ZIcon d={ZP.trash} size={16} />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {removing && (
        <ConfirmDialog
          title={`Delete the category “${removing.name}”?`}
          confirmLabel="Delete category"
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            if (await call({ method: 'DELETE' }, `/api/template-categories?id=${encodeURIComponent(removing.id)}`)) setRemoving(null)
          }}
        >
          <p>{removing.count === 0 ? 'No template uses it.' : `${removing.count} template${removing.count === 1 ? '' : 's'} will move to “Uncategorised”. No template is deleted.`}</p>
        </ConfirmDialog>
      )}
    </>
  )
}
