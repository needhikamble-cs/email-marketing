'use client'

import { useCallback, useEffect, useState } from 'react'

import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'

import type { StepProps } from './state'

interface PreviewData {
  html: string
  subject: string
  text: string
  unresolved: string[]
}

/**
 * Renders one merged message exactly as it will be sent. The iframe is
 * sandboxed with no allow-scripts, so a template cannot run anything against
 * this page.
 */
export function PreviewStep({ campaign, validation }: StepProps) {
  const [index, setIndex] = useState(0)
  const [preview, setPreview] = useState<PreviewData | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<'desktop' | 'mobile' | 'text'>('desktop')

  // Preview every row in the sheet, not only the sendable ones — seeing why a
  // blocked row looks wrong is part of fixing it.
  const rows = validation?.rows ?? []
  const row = rows[index]

  const load = useCallback(async () => {
    if (!row || !campaign.html) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          html: campaign.html,
          subject: campaign.subject,
          values: row.values,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not build the preview.')
      setPreview(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the preview.')
    } finally {
      setBusy(false)
    }
  }, [campaign.html, campaign.subject, row])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    // Reset to the first row when a new sheet is loaded.
    if (index >= rows.length) setIndex(0)
  }, [rows.length, index])

  if (!campaign.html || rows.length === 0) {
    return (
      <Card title="Preview">
        <p className="text-sm text-ink-500">
          Upload a template and a recipient sheet to preview the merged emails.
        </p>
      </Card>
    )
  }

  return (
    <Card
      title="Preview"
      subtitle={`Showing row ${index + 1} of ${rows.length} exactly as it will be sent.`}
      actions={
        <div className="flex gap-1 rounded border border-hairline p-0.5">
          {(['desktop', 'mobile', 'text'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              className={`rounded px-3 py-1 text-xs font-semibold capitalize ${
                view === mode ? 'bg-brand-700 text-white' : 'text-ink-500 hover:bg-shell'
              }`}
            >
              {mode === 'text' ? 'Plain text' : mode}
            </button>
          ))}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={() => setIndex(0)} disabled={index === 0}>
            ⏮ First
          </Button>
          <Button
            variant="ghost"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
          >
            ← Previous
          </Button>
          <input
            type="number"
            min={1}
            max={rows.length}
            value={index + 1}
            onChange={(e) => {
              const n = Number(e.target.value)
              if (n >= 1 && n <= rows.length) setIndex(n - 1)
            }}
            className="tabular w-20 rounded border border-hairline px-2 py-1.5 text-center text-sm"
          />
          <Button
            variant="ghost"
            onClick={() => setIndex((i) => Math.min(rows.length - 1, i + 1))}
            disabled={index >= rows.length - 1}
          >
            Next →
          </Button>
          <Button
            variant="ghost"
            onClick={() => setIndex(rows.length - 1)}
            disabled={index >= rows.length - 1}
          >
            Last ⏭
          </Button>
        </div>

        {row && (
          <div className="rounded border border-hairline bg-shell px-4 py-3 text-sm">
            <p>
              <span className="text-ink-400">To:</span>{' '}
              <span className="font-semibold text-ink-900">{row.email || '(no address)'}</span>
              {!row.sendable && (
                <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                  This row will NOT be sent
                </span>
              )}
              {row.suppressed && (
                <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  On the do-not-send list
                </span>
              )}
            </p>
            <p className="mt-1">
              <span className="text-ink-400">Subject:</span>{' '}
              <span className="font-semibold text-ink-900">
                {preview?.subject || campaign.subject || '(no subject)'}
              </span>
            </p>
          </div>
        )}

        {preview && preview.unresolved.length > 0 && (
          <Alert tone="error" title="Placeholders with no value">
            {preview.unresolved.map((p) => `{{${p}}}`).join(', ')} will appear literally in this
            email. Go back to the mapping and fix it.
          </Alert>
        )}

        {error && <Alert tone="error">{error}</Alert>}

        {busy && !preview ? (
          <p className="flex items-center gap-2 text-sm text-ink-500">
            <Spinner /> Building the preview…
          </p>
        ) : preview ? (
          view === 'text' ? (
            <pre className="max-h-[640px] overflow-auto border border-hairline bg-white p-4 text-xs leading-relaxed whitespace-pre-wrap text-ink-700">
              {preview.text}
            </pre>
          ) : (
            <div className="flex justify-center border border-hairline bg-shell p-4">
              <iframe
                title="Email preview"
                srcDoc={preview.html}
                sandbox=""
                className="h-[640px] border border-hairline bg-white"
                style={{ width: view === 'mobile' ? 390 : '100%', maxWidth: '100%' }}
              />
            </div>
          )
        ) : null}
      </div>
    </Card>
  )
}
