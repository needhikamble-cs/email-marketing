'use client'

import { useEffect, useRef, useState } from 'react'

import { inputClass } from '@/components/ui'
import type { ContactListSummary } from '@/lib/lists'

const COMMON = ['Client name', 'Company name', 'Contact person', 'Email']

/**
 * "Insert placeholder" dropdown. Offers the placeholders already in the
 * template, the columns of a chosen saved contact list, common names, and a
 * custom one. Buttons use onMouseDown + preventDefault so the text box keeps
 * focus and the cursor position is not lost.
 */
export function PlaceholderMenu({
  existing,
  onInsert,
}: {
  existing: string[]
  onInsert: (name: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const [lists, setLists] = useState<ContactListSummary[]>([])
  const [listId, setListId] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open || lists.length > 0) return
    void fetch('/api/lists')
      .then((r) => r.json())
      .then((d) => setLists(d.lists ?? []))
      .catch(() => {})
  }, [open, lists.length])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const listHeaders = lists.find((l) => l.id === listId)?.headers ?? []

  const chip = (name: string) => (
    <button
      key={name}
      type="button"
      onMouseDown={(e) => {
        e.preventDefault()
        onInsert(name)
      }}
      className="rounded bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
    >
      {name}
    </button>
  )

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        className="rounded border border-brand-700 bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
      >
        {'{{ }}'} Insert placeholder ▾
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-80 space-y-3 border border-hairline bg-white p-3 shadow-lg">
          <p className="text-xs text-ink-500">
            Click in a text box first, then choose. It is inserted where the cursor is.
          </p>
          {existing.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold tracking-wide text-ink-700 uppercase">In this template</p>
              <div className="flex flex-wrap gap-1.5">{existing.map(chip)}</div>
            </div>
          )}
          <div>
            <p className="mb-1 text-xs font-semibold tracking-wide text-ink-700 uppercase">From a contact list</p>
            <select className={inputClass} value={listId} onChange={(e) => setListId(e.target.value)}>
              <option value="">— choose a list —</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            {listHeaders.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">{listHeaders.map(chip)}</div>
            )}
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold tracking-wide text-ink-700 uppercase">Common</p>
            <div className="flex flex-wrap gap-1.5">{COMMON.map(chip)}</div>
          </div>
          <div className="flex gap-2">
            <input
              data-no-insert
              className={inputClass}
              placeholder="Custom name, e.g. Site name"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && custom.trim()) {
                  e.preventDefault()
                  onInsert(custom.trim())
                  setCustom('')
                }
              }}
            />
            <button
              type="button"
              disabled={!custom.trim()}
              onClick={() => {
                onInsert(custom.trim())
                setCustom('')
              }}
              className="rounded bg-brand-700 px-3 text-sm font-semibold text-white disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
