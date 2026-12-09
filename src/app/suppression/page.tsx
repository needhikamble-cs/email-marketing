'use client'

import { useCallback, useEffect, useState } from 'react'

import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import type { SuppressionEntry } from '@/lib/suppression'

export default function SuppressionPage() {
  const [entries, setEntries] = useState<SuppressionEntry[]>([])
  const [emails, setEmails] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('')

  const load = useCallback(async () => {
    try {
      const data = await fetch('/api/suppression').then((r) => r.json())
      setEntries(data.entries ?? [])
    } catch {
      setError('Could not load the do-not-send list.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function add() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/suppression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails, reason }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not add those addresses.')
      setEntries(data.entries)
      setEmails('')
      setNotice(
        `Added ${data.added} address${data.added === 1 ? '' : 'es'}` +
          (data.skipped ? `, ${data.skipped} already on the list.` : '.'),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add those addresses.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(email: string) {
    if (!confirm(`Remove ${email} from the do-not-send list? They will receive future campaigns.`))
      return
    const res = await fetch(`/api/suppression?email=${encodeURIComponent(email)}`, {
      method: 'DELETE',
    })
    const data = await res.json()
    if (res.ok) setEntries(data.entries)
  }

  const visible = filter
    ? entries.filter(
        (e) =>
          e.email.includes(filter.toLowerCase()) ||
          e.reason.toLowerCase().includes(filter.toLowerCase()),
      )
    : entries

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl text-brand-700">Do-not-send list</h1>
        <p className="mt-1 text-sm text-ink-500">
          Addresses here are skipped on every campaign, and the skip is recorded in the send log as
          evidence the request was honoured.
        </p>
      </div>

      <Alert tone="info" title="How opt-outs reach this list">
        This app has no unsubscribe link — it runs on your machine, so there is no public URL for
        one. Put a line in the email footer asking clients to reply with UNSUBSCRIBE, and add those
        addresses here when the replies arrive.
      </Alert>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <Card title="Add addresses">
        <div className="space-y-4">
          <Field
            label="Email addresses"
            hint="One per line, or separated by commas or semicolons."
          >
            <textarea
              className={`${inputClass} h-28 font-mono text-xs`}
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
              placeholder={'someone@client.com\nanother@client.com'}
            />
          </Field>
          <Field label="Reason" hint="Optional, but useful when reviewing the list later.">
            <input
              className={inputClass}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Replied UNSUBSCRIBE, 14-Aug-2026"
            />
          </Field>
          <Button onClick={() => void add()} disabled={busy || !emails.trim()}>
            {busy && <Spinner />}
            Add to list
          </Button>
        </div>
      </Card>

      <Card
        title={`${entries.length} suppressed address${entries.length === 1 ? '' : 'es'}`}
        actions={
          entries.length > 5 ? (
            <input
              className="rounded border border-hairline px-3 py-1.5 text-sm"
              placeholder="Filter…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          ) : undefined
        }
      >
        {entries.length === 0 ? (
          <p className="text-sm text-ink-500">The list is empty.</p>
        ) : (
          <div className="max-h-[480px] overflow-auto border border-hairline">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-shell">
                <tr className="text-left">
                  <th className="px-3 py-2 font-semibold">Email</th>
                  <th className="px-3 py-2 font-semibold">Reason</th>
                  <th className="px-3 py-2 font-semibold">Added</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <tr key={entry.email} className="border-t border-hairline">
                    <td className="px-3 py-2 font-medium text-ink-900">{entry.email}</td>
                    <td className="px-3 py-2 text-ink-500">{entry.reason || '—'}</td>
                    <td className="px-3 py-2 text-ink-400">{entry.addedAt}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        className="text-xs text-red-700 underline"
                        onClick={() => void remove(entry.email)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-ink-400">
          Stored in the database. Every campaign skips these addresses.
        </p>
      </Card>
    </div>
  )
}
