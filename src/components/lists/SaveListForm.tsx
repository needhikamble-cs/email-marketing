'use client'

import { useMemo, useState } from 'react'

import { CategoryPicker, createCategoryRequest, useCategories } from '@/components/categories/CategoryPicker'
import { Alert, Button, Field, Spinner, inputClass } from '@/components/ui'
import { isValidEmail } from '@/lib/mapping'
import type { ContactList, ImportReport } from '@/lib/lists'

/**
 * Pre-checks a sheet (blank, repeated and invalid addresses), then saves it as
 * a named contact list. Used on the Contacts page and in the campaign flow.
 */
export function SaveListForm({
  headers,
  rows,
  emailColumn,
  sheetFilename,
  defaultName,
  onSaved,
}: {
  headers: string[]
  rows: Record<string, string>[]
  emailColumn: string
  sheetFilename: string
  defaultName: string
  onSaved: (list: ContactList, report: ImportReport) => void
}) {
  const [name, setName] = useState(defaultName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [categoryIds, setCategoryIds] = useState<string[]>([])
  const cats = useCategories()

  const check = useMemo(() => {
    const seen = new Set<string>()
    let blank = 0
    let duplicate = 0
    let invalid = 0
    for (const row of rows) {
      const email = (row[emailColumn] ?? '').trim().toLowerCase()
      if (!email) blank += 1
      else if (seen.has(email)) duplicate += 1
      else {
        seen.add(email)
        if (!isValidEmail(email)) invalid += 1
      }
    }
    return { blank, duplicate, invalid, keep: seen.size }
  }, [rows, emailColumn])

  async function save() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, headers, emailColumn, sheetFilename, rows, categoryIds }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save the list.')
      onSaved(data.list, data.report)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the list.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <Field label="List name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div>
        <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
          Topics (optional)
        </span>
        <CategoryPicker
          categories={cats.categories}
          value={categoryIds}
          onChange={setCategoryIds}
          onCreate={async (n) => {
            const c = await createCategoryRequest(n)
            await cats.reload()
            setCategoryIds((prev) => [...prev, c.id])
          }}
        />
        <span className="mt-1 block text-xs text-ink-400">
          Every contact in this file gets these topics. You can change them per contact later.
        </span>
      </div>
      <p className="text-sm text-ink-500">
        {check.keep.toLocaleString('en-IN')} contacts will be saved.
        {check.duplicate > 0 && ` ${check.duplicate} repeated address(es) will be skipped.`}
        {check.blank > 0 && ` ${check.blank} row(s) with no email will be skipped.`}
        {check.invalid > 0 &&
          ` ${check.invalid} address(es) look invalid; they are kept but flagged, and will not be sent.`}
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Button onClick={() => void save()} disabled={busy || !name.trim() || !emailColumn}>
        {busy && <Spinner />} Save as contact list
      </Button>
    </div>
  )
}
