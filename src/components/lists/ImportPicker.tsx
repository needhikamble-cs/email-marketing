'use client'

import { useEffect, useMemo, useState } from 'react'

import { CategoryPicker, createCategoryRequest, useCategories } from '@/components/categories/CategoryPicker'
import { Alert, Field, Spinner, inputClass } from '@/components/ui'
import { isValidEmail } from '@/lib/mapping'

export interface PickedSheet {
  filename: string
  headers: string[]
  rows: Record<string, string>[]
  emailColumn: string
  categoryIds: string[]
}

interface Parsed {
  filename: string
  sheetNames: string[]
  activeSheet: string
  headers: string[]
  rows: Record<string, string>[]
  auto: { emailColumn: string }
}

/**
 * Choose a spreadsheet (.xlsx / .csv), check the email column, optionally tag the contacts with
 * categories. Reports the result up as `value`; null until a usable sheet is chosen.
 */
export function ImportPicker({ onChange }: { onChange: (v: PickedSheet | null) => void }) {
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [emailColumn, setEmailColumn] = useState('')
  const [categoryIds, setCategoryIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cats = useCategories()

  async function parse(file: File, sheet?: string) {
    setBusy(true)
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('placeholders', '[]')
      if (sheet) body.append('sheet', sheet)
      const res = await fetch('/api/parse/excel', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read that spreadsheet.')
      setFile(file)
      setParsed(data)
      setEmailColumn(data.auto.emailColumn)
    } catch (err) {
      setParsed(null)
      setError(err instanceof Error ? err.message : 'Could not read that spreadsheet.')
    } finally {
      setBusy(false)
    }
  }

  const check = useMemo(() => {
    if (!parsed || !emailColumn) return null
    const seen = new Set<string>()
    let blank = 0
    let duplicate = 0
    let invalid = 0
    for (const row of parsed.rows) {
      const email = (row[emailColumn] ?? '').trim().toLowerCase()
      if (!email) blank += 1
      else if (seen.has(email)) duplicate += 1
      else {
        seen.add(email)
        if (!isValidEmail(email)) invalid += 1
      }
    }
    return { blank, duplicate, invalid, keep: seen.size }
  }, [parsed, emailColumn])

  useEffect(() => {
    onChange(
      parsed && emailColumn && check && check.keep > 0
        ? { filename: parsed.filename, headers: parsed.headers, rows: parsed.rows, emailColumn, categoryIds }
        : null,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, emailColumn, categoryIds, check])

  return (
    <div className="space-y-3">
      <input
        type="file"
        accept=".xlsx,.xlsm,.csv"
        className="w-full text-sm file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-brand-900"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void parse(f)
        }}
      />
      {busy && (
        <p className="flex items-center gap-2 text-sm text-ink-500">
          <Spinner /> Reading the sheet…
        </p>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {parsed && (
        <div className="space-y-3">
          {parsed.sheetNames.length > 1 && file && (
            <Field label="Sheet">
              <select className={inputClass} value={parsed.activeSheet} onChange={(e) => void parse(file, e.target.value)}>
                {parsed.sheetNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Email column">
            <select className={inputClass} value={emailColumn} onChange={(e) => setEmailColumn(e.target.value)}>
              <option value="">— choose a column —</option>
              {parsed.headers.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </Field>
          {check && (
            <p className="text-sm text-ink-700">
              <strong>{check.keep.toLocaleString('en-IN')}</strong> contacts will be added from{' '}
              {parsed.rows.length.toLocaleString('en-IN')} rows
              {check.duplicate > 0 && `, ${check.duplicate} repeated skipped`}
              {check.blank > 0 && `, ${check.blank} without email skipped`}
              {check.invalid > 0 && `, ${check.invalid} flagged as invalid`}.
            </p>
          )}
          <div>
            <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">Topics (optional)</span>
            <CategoryPicker
              categories={cats.categories}
              value={categoryIds}
              onChange={setCategoryIds}
              onCreate={async (name) => {
                const c = await createCategoryRequest(name)
                await cats.reload()
                setCategoryIds((ids) => [...ids, c.id])
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
