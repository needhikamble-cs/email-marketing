'use client'

import { useEffect, useRef, useState } from 'react'

import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import type { PreflightIssue, SavedTemplate } from '@/lib/types'

import { IssueList } from './IssueList'
import { formatBytes, type StepProps } from './state'

export function TemplateStep({ campaign, update }: Pick<StepProps, 'campaign' | 'update'>) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [issues, setIssues] = useState<PreflightIssue[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<SavedTemplate[]>([])
  const [saveName, setSaveName] = useState('')
  const [notice, setNotice] = useState('')
  const [downloadingSheet, setDownloadingSheet] = useState(false)

  useEffect(() => {
    void fetch('/api/templates')
      .then((r) => r.json())
      .then((d) => setSaved(d.templates ?? []))
      .catch(() => {})
  }, [])

  async function downloadRecipientTemplate(placeholders: string[], name: string) {
    setDownloadingSheet(true)
    try {
      const res = await fetch('/api/templates/excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placeholders, filename: name }),
      })
      if (!res.ok) throw new Error('Could not generate the recipient list template.')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${name}-recipients-template.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the recipient list template.')
    } finally {
      setDownloadingSheet(false)
    }
  }

  async function handleFile(file: File) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const body = new FormData()
      body.append('file', file)
      const res = await fetch('/api/parse/html', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not read that HTML file.')

      setIssues(data.issues ?? [])
      update({
        html: data.html,
        htmlFilename: data.filename,
        placeholders: data.placeholders,
        // Clear any mapping built against the previous template.
        mapping: {},
        campaignName: campaign.campaignName || data.filename.replace(/\.html?$/i, ''),
      })
      const baseName = data.filename.replace(/\.html?$/i, '')
      setSaveName(baseName)
      await downloadRecipientTemplate(data.placeholders ?? [], baseName)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that HTML file.')
    } finally {
      setBusy(false)
    }
  }

  async function useSaved(id: string) {
    if (!id) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/templates?id=${encodeURIComponent(id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load that template.')

      const parsed = await fetch('/api/parse/html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html: data.html }),
      }).then((r) => r.json())

      setIssues(parsed.issues ?? [])
      update({
        html: data.html,
        htmlFilename: data.template.filename,
        placeholders: parsed.placeholders,
        mapping: {},
        campaignName: campaign.campaignName || data.template.name,
        // Start from the template's default subject, but never overwrite one already typed.
        subject: campaign.subject || data.template.subject || '',
      })
      setSaveName(data.template.name)
      await downloadRecipientTemplate(parsed.placeholders ?? [], data.template.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that template.')
    } finally {
      setBusy(false)
    }
  }

  async function saveTemplate() {
    if (!campaign.html || !saveName.trim()) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: saveName, html: campaign.html }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save the template.')
      setNotice(`Saved "${data.template.name}" for reuse.`)
      setSaved((prev) => [data.template, ...prev])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the template.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="Template"
      subtitle="Reuse a saved template, or upload the finished HTML."
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
              Upload HTML file
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm"
              className="w-full text-sm file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-brand-900"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleFile(file)
              }}
            />
          </div>

          {saved.length > 0 && (
            <Field
              label="Or reuse a saved template"
              hint={
                <>
                  <a href="/templates" target="_blank" rel="noreferrer" className="text-brand-700 underline">
                    Open the template editor
                  </a>{' '}
                  in a new tab to create or edit one. Reload this page after saving to see it here.
                </>
              }
            >
              <select
                className={inputClass}
                defaultValue=""
                onChange={(e) => void useSaved(e.target.value)}
              >
                <option value="">Choose a saved template…</option>
                {saved.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} — {new Date(t.savedAt).toLocaleDateString('en-IN')}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        {busy && (
          <p className="flex items-center gap-2 text-sm text-ink-500">
            <Spinner /> Reading the file…
          </p>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        {campaign.html && (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded border border-hairline bg-shell px-4 py-3 text-sm">
              <span className="font-semibold text-ink-900">{campaign.htmlFilename}</span>
              <span className="text-ink-400">{formatBytes(campaign.html.length)}</span>
              <span className="text-ink-500">
                {campaign.placeholders.length} placeholder
                {campaign.placeholders.length === 1 ? '' : 's'} found
              </span>
            </div>

            {campaign.placeholders.length === 0 ? (
              <Alert tone="warn" title="No placeholders in this template">
                Nothing will be personalised — every client receives an identical message. If you
                meant to personalise it, add <code>{'{{Client name}}'}</code> style placeholders to
                the HTML and upload again.
              </Alert>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold tracking-wide text-ink-700 uppercase">
                    Placeholders detected
                  </p>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      void downloadRecipientTemplate(
                        campaign.placeholders,
                        saveName || campaign.htmlFilename.replace(/\.html?$/i, ''),
                      )
                    }
                    disabled={downloadingSheet}
                  >
                    {downloadingSheet ? <Spinner /> : null} Download recipient list template
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {campaign.placeholders.map((p) => (
                    <code
                      key={p}
                      className="rounded bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700"
                    >
                      {`{{${p}}}`}
                    </code>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-400">
                  A blank recipient template — one column per placeholder, plus the email address —
                  has been downloaded. Fill it in one row per client and upload it in step 2.
                </p>
              </div>
            )}

            <IssueList issues={issues} />

            <div className="flex flex-wrap items-end gap-3 border-t border-hairline pt-4">
              <Field label="Save this template for reuse" className="min-w-64 flex-1">
                <input
                  className={inputClass}
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="Regulatory update — August 2026"
                />
              </Field>
              <Button variant="secondary" onClick={() => void saveTemplate()} disabled={busy}>
                Save template
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  )
}
