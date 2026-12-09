'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { CategoryPicker, useCategories } from '@/components/categories/CategoryPicker'
import { SaveListForm } from '@/components/lists/SaveListForm'
import { Alert, Button, Card, Field, Spinner, Stat, inputClass } from '@/components/ui'
import type { RecipientStats } from '@/lib/categoryQueries'
import type { ContactListSummary } from '@/lib/lists'

import type { StepProps } from './state'

/**
 * Upload the recipient sheet, then review how its columns line up with the
 * template placeholders. Auto-matching only pre-fills the selects — the user
 * always sees and confirms the result.
 */
export function RecipientsStep({ campaign, update, validation }: StepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lastFile, setLastFile] = useState<File | null>(null)
  const [showRows, setShowRows] = useState(false)
  const [source, setSource] = useState<'upload' | 'list' | 'category'>(
    campaign.listId ? 'list' : campaign.categoryIds.length > 0 ? 'category' : 'upload',
  )
  const cats = useCategories()
  const [catStats, setCatStats] = useState<RecipientStats | null>(null)
  const catRequest = useRef(0)
  const [lists, setLists] = useState<ContactListSummary[]>([])
  const [listsLoaded, setListsLoaded] = useState(false)
  const [savingList, setSavingList] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    void fetch('/api/lists')
      .then((r) => r.json())
      .then((d) => setLists(d.lists ?? []))
      .catch(() => setError('Could not load your saved lists.'))
      .finally(() => setListsLoaded(true))
  }, [])

  /**
   * Builds the recipient rows for the chosen categories on the server (merging lists,
   * removing repeats, invalid, do-not-send and unsubscribed addresses) and shows the counts.
   * Runs again every time this step opens, so new unsubscribes are picked up.
   */
  async function loadCategories(ids: string[]) {
    const req = ++catRequest.current
    setError('')
    setNotice('')
    if (ids.length === 0) {
      setCatStats(null)
      update({
        categoryIds: [],
        listId: '',
        sheetFilename: '',
        headers: [],
        rows: [],
        mapping: {},
        emailColumn: '',
      })
      return
    }
    update({ categoryIds: ids, listId: '' })
    setBusy(true)
    try {
      const res = await fetch('/api/categories/recipients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryIds: ids, placeholders: campaign.placeholders }),
      })
      const data = await res.json()
      if (req !== catRequest.current) return // a newer selection is already loading
      if (!res.ok) throw new Error(data.error ?? 'Could not load those topics.')

      // Keep columns the user already mapped, where those columns still exist.
      const mapping: Record<string, string> = {}
      for (const ph of campaign.placeholders) {
        const prev = campaign.mapping[ph]
        if (prev && data.headers.includes(prev)) mapping[ph] = prev
        else if (data.auto.mapping[ph]) mapping[ph] = data.auto.mapping[ph]
      }
      setLastFile(null)
      setCatStats(data.stats)
      update({
        categoryIds: data.categories.map((c: { id: string }) => c.id),
        listId: '',
        sheetFilename: `Topics: ${data.categories.map((c: { name: string }) => c.name).join(', ')}`,
        sheetNames: [],
        activeSheet: '',
        headers: data.headers,
        rows: data.rows,
        mapping,
        emailColumn: data.emailColumn,
      })
    } catch (err) {
      if (req === catRequest.current) {
        setError(err instanceof Error ? err.message : 'Could not load those topics.')
      }
    } finally {
      if (req === catRequest.current) setBusy(false)
    }
  }

  useEffect(() => {
    if (campaign.categoryIds.length > 0) void loadCategories(campaign.categoryIds)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function pickList(listId: string) {
    if (!listId) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/lists/rows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: listId, placeholders: campaign.placeholders }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load that list.')
      setLastFile(null)
      setCatStats(null)
      update({
        categoryIds: [],
        listId: data.listId,
        sheetFilename: data.filename,
        sheetNames: [],
        activeSheet: '',
        headers: data.headers,
        rows: data.rows,
        mapping: data.auto.mapping,
        emailColumn: data.auto.emailColumn,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that list.')
    } finally {
      setBusy(false)
    }
  }

  async function upload(file: File, sheet?: string) {
    setBusy(true)
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('placeholders', JSON.stringify(campaign.placeholders))
      if (sheet) body.append('sheet', sheet)

      const res = await fetch('/api/parse/excel', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read that spreadsheet.')

      setLastFile(file)
      setNotice('')
      setCatStats(null)
      update({
        categoryIds: [],
        listId: '',
        sheetFilename: data.filename,
        sheetNames: data.sheetNames,
        activeSheet: data.activeSheet,
        headers: data.headers,
        rows: data.rows,
        mapping: data.auto.mapping,
        emailColumn: data.auto.emailColumn,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that spreadsheet.')
    } finally {
      setBusy(false)
    }
  }

  const unmapped = campaign.placeholders.filter((p) => !campaign.mapping[p])
  const summary = validation?.summary

  return (
    <Card
      title="Recipients"
      subtitle="One row per client. One column per placeholder, plus the email address."
    >
      <div className="space-y-5">
        {campaign.placeholders.length === 0 && !campaign.html && (
          <Alert tone="info">Upload the HTML template first so the columns can be matched.</Alert>
        )}

        <div className="flex gap-2">
          <Button variant={source === 'list' ? 'primary' : 'secondary'} onClick={() => setSource('list')}>
            Saved list
          </Button>
          <Button variant={source === 'category' ? 'primary' : 'secondary'} onClick={() => setSource('category')}>
            By topic
          </Button>
          <Button variant={source === 'upload' ? 'primary' : 'secondary'} onClick={() => setSource('upload')}>
            Upload a file
          </Button>
        </div>

        {source === 'category' && (
          <div className="space-y-3">
            <div>
              <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
                Choose one or more topics
              </span>
              {cats.error && <p className="mb-2 text-sm font-medium text-red-700">{cats.error}</p>}
              {!cats.loaded ? (
                <p className="flex items-center gap-2 text-sm text-ink-500">
                  <Spinner /> Loading topics…
                </p>
              ) : (
                <CategoryPicker
                  categories={cats.categories}
                  value={campaign.categoryIds}
                  onChange={(ids) => void loadCategories(ids)}
                  showCounts
                />
              )}
              <p className="mt-2 text-xs text-ink-400">
                Contacts from every saved list in these topics are combined. Repeated addresses,
                do-not-send and unsubscribed contacts are left out automatically. Assign topics
                on the{' '}
                <Link href="/contacts" className="font-semibold text-brand-700 hover:underline">
                  Contacts page
                </Link>
                .
              </p>
            </div>

            {catStats && campaign.categoryIds.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <Stat label="Contacts found" value={catStats.matched.toLocaleString('en-IN')} />
                  <Stat
                    label="Repeats removed"
                    value={catStats.duplicates.toLocaleString('en-IN')}
                    tone={catStats.duplicates ? 'text-amber-600' : 'text-ink-400'}
                  />
                  <Stat
                    label="Invalid address"
                    value={catStats.invalid.toLocaleString('en-IN')}
                    tone={catStats.invalid ? 'text-amber-600' : 'text-ink-400'}
                  />
                  <Stat
                    label="Do-not-send / unsubscribed"
                    value={catStats.suppressed.toLocaleString('en-IN')}
                    tone={catStats.suppressed ? 'text-amber-600' : 'text-ink-400'}
                  />
                  <Stat
                    label="Recipients"
                    value={catStats.recipients.toLocaleString('en-IN')}
                    tone="text-leaf-600"
                  />
                </div>
                {catStats.recipients === 0 && (
                  <Alert tone="warn">
                    No one is left to send to in these topics. Choose other topics, or add
                    contacts to them on the Contacts page.
                  </Alert>
                )}
              </>
            )}
          </div>
        )}

        {source === 'list' && (
          <Field
            label="Choose a saved contact list"
            hint={
              listsLoaded && lists.length === 0
                ? 'You have no saved lists yet. Upload a file here and save it, or import one on the Contacts page.'
                : 'Manage lists on the Contacts page.'
            }
          >
            <select
              className={inputClass}
              value={campaign.listId}
              onChange={(e) => void pickList(e.target.value)}
            >
              <option value="">— choose a list —</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.contactCount.toLocaleString('en-IN')} contacts)
                </option>
              ))}
            </select>
          </Field>
        )}

        {source === 'upload' && (
        <div>
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
            Upload .xlsx or .csv
          </span>
          <input
            type="file"
            accept=".xlsx,.xlsm,.csv"
            className="w-full text-sm file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-brand-900"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void upload(file)
            }}
          />
          <p className="mt-1 text-xs text-ink-400">
            Legacy .xls is not supported — open it in Excel and save as .xlsx first.
          </p>
        </div>
        )}

        {busy && (
          <p className="flex items-center gap-2 text-sm text-ink-500">
            <Spinner /> {source === 'category' ? 'Finding contacts…' : 'Reading the sheet…'}
          </p>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        {campaign.rows.length > 0 && (
          <>
            {!campaign.listId && campaign.categoryIds.length === 0 && campaign.emailColumn && (
              <div className="rounded border border-hairline bg-shell px-4 py-3 text-sm">
                {savingList ? (
                  <SaveListForm
                    headers={campaign.headers}
                    rows={campaign.rows}
                    emailColumn={campaign.emailColumn}
                    sheetFilename={campaign.sheetFilename}
                    defaultName={campaign.sheetFilename.replace(/.(xlsx|xlsm|csv)$/i, '')}
                    onSaved={(list) => {
                      setSavingList(false)
                      setLists((prev) => [{ ...list, contactCount: campaign.rows.length, invalidCount: 0 }, ...prev])
                      update({ listId: list.id })
                      setNotice(`Saved as contact list "${list.name}". Next time, pick it under "Saved list".`)
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="font-semibold text-brand-700 hover:underline"
                    onClick={() => setSavingList(true)}
                  >
                    Save these recipients as a contact list for next time
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-4 rounded border border-hairline bg-shell px-4 py-3 text-sm">
              <span className="font-semibold text-ink-900">{campaign.sheetFilename}</span>
              {campaign.sheetNames.length > 1 && lastFile && (
                <label className="flex items-center gap-2">
                  <span className="text-ink-500">Sheet:</span>
                  <select
                    className="rounded border border-hairline bg-white px-2 py-1 text-sm"
                    value={campaign.activeSheet}
                    onChange={(e) => void upload(lastFile, e.target.value)}
                  >
                    {campaign.sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span className="text-ink-500">
                {campaign.rows.length.toLocaleString('en-IN')} data rows ·{' '}
                {campaign.headers.length} columns
              </span>
            </div>

            {/* --- Column mapping ------------------------------------------ */}
            <div>
              <h3 className="mb-1 text-sm font-semibold text-ink-900">Column mapping</h3>
              <p className="mb-3 text-sm text-ink-500">
                Matched automatically where the names lined up. Check every row below before
                sending.
              </p>

              <div className="overflow-x-auto">
                <table className="w-full border border-hairline text-sm">
                  <thead>
                    <tr className="bg-brand-700 text-left text-white">
                      <th className="px-3 py-2 font-semibold">Template needs</th>
                      <th className="px-3 py-2 font-semibold">Column from your sheet</th>
                      <th className="px-3 py-2 font-semibold">Example value (row 1)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-hairline bg-leaf-100/50">
                      <td className="px-3 py-2 font-semibold text-leaf-700">
                        Recipient email address
                        <span className="ml-1 text-xs font-normal">(required)</span>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          className={inputClass}
                          value={campaign.emailColumn}
                          onChange={(e) => update({ emailColumn: e.target.value })}
                        >
                          <option value="">— choose a column —</option>
                          {campaign.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2 text-ink-500">
                        {campaign.emailColumn
                          ? campaign.rows[0]?.[campaign.emailColumn] || '(blank)'
                          : '—'}
                      </td>
                    </tr>

                    {campaign.placeholders.map((placeholder) => {
                      const column = campaign.mapping[placeholder] ?? ''
                      return (
                        <tr key={placeholder} className="border-t border-hairline">
                          <td className="px-3 py-2">
                            <code className="text-xs font-semibold text-brand-700">
                              {`{{${placeholder}}}`}
                            </code>
                          </td>
                          <td className="px-3 py-2">
                            <select
                              className={`${inputClass} ${column ? '' : 'border-red-400'}`}
                              value={column}
                              onChange={(e) =>
                                update({
                                  mapping: { ...campaign.mapping, [placeholder]: e.target.value },
                                })
                              }
                            >
                              <option value="">— not mapped —</option>
                              {campaign.headers.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 text-ink-500">
                            {column ? campaign.rows[0]?.[column] || '(blank)' : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {unmapped.length > 0 && (
                <div className="mt-3">
                  <Alert tone="error" title="Unmapped placeholders">
                    {unmapped.map((p) => `{{${p}}}`).join(', ')} — pick a column for each, or the
                    placeholder text will appear literally in the client&apos;s email.
                  </Alert>
                </div>
              )}
            </div>

            {/* --- Validation summary --------------------------------------- */}
            {summary && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink-900">Row check</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <Stat label="Total rows" value={summary.total} />
                  <Stat label="Will send" value={summary.sendable} tone="text-leaf-600" />
                  <Stat
                    label="Blocked"
                    value={summary.blocked}
                    tone={summary.blocked ? 'text-red-700' : 'text-ink-400'}
                  />
                  <Stat
                    label="Suppressed"
                    value={summary.suppressed}
                    tone={summary.suppressed ? 'text-amber-600' : 'text-ink-400'}
                  />
                  <Stat
                    label="Blank cells"
                    value={summary.missingValues}
                    tone={summary.missingValues ? 'text-amber-600' : 'text-ink-400'}
                  />
                </div>

                {summary.duplicates > 0 && (
                  <label className="mt-3 flex items-start gap-2 rounded border border-hairline bg-shell px-4 py-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={campaign.allowDuplicates}
                      onChange={(e) => update({ allowDuplicates: e.target.checked })}
                    />
                    <span>
                      <span className="font-semibold text-ink-900">
                        Send to repeated addresses anyway
                      </span>
                      <span className="mt-0.5 block text-ink-500">
                        {summary.duplicates} row{summary.duplicates === 1 ? '' : 's'} repeat an
                        address already used earlier in the sheet. They are skipped by default so no
                        client gets the same email twice. Tick this only when the repeats are
                        deliberate — for example, several test rows going to your own address.
                      </span>
                    </span>
                  </label>
                )}

                {validation && validation.rows.some((r) => r.issues.length > 0) && (
                  <div className="mt-3">
                    <Button variant="ghost" onClick={() => setShowRows((v) => !v)}>
                      {showRows ? 'Hide' : 'Show'} the{' '}
                      {validation.rows.filter((r) => r.issues.length > 0).length} rows with problems
                    </Button>

                    {showRows && (
                      <div className="mt-2 max-h-80 overflow-auto border border-hairline">
                        <table className="w-full text-sm">
                          <thead className="sticky top-0 bg-shell">
                            <tr className="text-left">
                              <th className="px-3 py-2 font-semibold">Row</th>
                              <th className="px-3 py-2 font-semibold">Email</th>
                              <th className="px-3 py-2 font-semibold">Problem</th>
                            </tr>
                          </thead>
                          <tbody>
                            {validation.rows
                              .filter((r) => r.issues.length > 0)
                              .map((row) => (
                                <tr key={row.rowNumber} className="border-t border-hairline">
                                  <td className="tabular px-3 py-2 text-ink-400">
                                    {row.rowNumber}
                                  </td>
                                  <td className="px-3 py-2">{row.email || '(blank)'}</td>
                                  <td
                                    className={`px-3 py-2 ${
                                      row.sendable ? 'text-amber-700' : 'text-red-700'
                                    }`}
                                  >
                                    {row.issues.map((i) => i.message).join(' ')}
                                    {row.sendable && (
                                      <span className="ml-1 text-ink-400">
                                        (will still be sent)
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}
