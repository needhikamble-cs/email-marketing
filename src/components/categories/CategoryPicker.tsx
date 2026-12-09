'use client'

import { useCallback, useEffect, useState } from 'react'

import type { CategorySummary } from '@/lib/categories'

/** Loads the category list once, with a reload for after create / rename / delete. */
export function useCategories() {
  const [categories, setCategories] = useState<CategorySummary[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      const res = await fetch('/api/categories')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load topics.')
      setCategories(data.categories ?? [])
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load topics.')
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { categories, loaded, error, reload }
}

const chipBase = 'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition-colors'
const chipOn = 'border-brand-700 bg-brand-700 text-white'
const chipOff = 'border-hairline bg-white text-ink-700 hover:border-brand-700'

/**
 * Toggle chips for choosing categories. With `onCreate`, a small "+ New" box lets
 * the user add a category without leaving the screen.
 */
export function CategoryPicker({
  categories,
  value,
  onChange,
  showCounts = false,
  extra,
  onCreate,
}: {
  categories: CategorySummary[]
  value: string[]
  onChange: (ids: string[]) => void
  showCounts?: boolean
  /** An extra chip (e.g. "Uncategorised") that behaves like a category. */
  extra?: { id: string; label: string }
  onCreate?: (name: string) => Promise<void>
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])

  async function create() {
    if (!onCreate || !name.trim()) return
    setBusy(true)
    setError('')
    try {
      await onCreate(name.trim())
      setName('')
      setAdding(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the topic.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={value.includes(c.id)}
            className={`${chipBase} ${value.includes(c.id) ? chipOn : chipOff}`}
            onClick={() => toggle(c.id)}
          >
            {c.name}
            {showCounts && (
              <span className={`tabular text-xs font-normal ${value.includes(c.id) ? 'text-white/80' : 'text-ink-400'}`}>
                {c.contactCount.toLocaleString('en-IN')}
              </span>
            )}
          </button>
        ))}
        {extra && (
          <button
            type="button"
            aria-pressed={value.includes(extra.id)}
            className={`${chipBase} border-dashed ${value.includes(extra.id) ? chipOn : chipOff}`}
            onClick={() => toggle(extra.id)}
          >
            {extra.label}
          </button>
        )}
        {categories.length === 0 && !extra && <span className="text-sm text-ink-400">No topics yet.</span>}
        {onCreate &&
          (adding ? (
            <span className="inline-flex items-center gap-2">
              <input
                autoFocus
                className="w-40 rounded border border-hairline bg-white px-2 py-1 text-sm focus:border-brand-700"
                placeholder="Topic name"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void create()
                  }
                  if (e.key === 'Escape') setAdding(false)
                }}
              />
              <button
                type="button"
                disabled={busy || !name.trim()}
                className="text-sm font-semibold text-brand-700 hover:underline disabled:opacity-40"
                onClick={() => void create()}
              >
                Add
              </button>
              <button type="button" className="text-sm text-ink-500 hover:underline" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => setAdding(true)}>
              + New category
            </button>
          ))}
      </div>
      {error && <p className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  )
}

/** Small read-only labels for the categories a contact carries. */
export function CategoryBadges({ ids, categories }: { ids: string[]; categories: { id: string; name: string }[] }) {
  const names = ids.map((id) => categories.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n))
  if (names.length === 0) return <span className="text-xs text-ink-400">—</span>
  return (
    <span className="flex flex-wrap gap-1">
      {names.map((n) => (
        <span key={n} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
          {n}
        </span>
      ))}
    </span>
  )
}

/** Creates a category and refreshes the list. Shared by every screen that offers "+ New topic". */
export async function createCategoryRequest(name: string): Promise<{ id: string; name: string }> {
  const res = await fetch('/api/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not create the topic.')
  return data.category
}
