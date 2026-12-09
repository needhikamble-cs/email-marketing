'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { formatBytes } from '@/components/campaign/state'
import { Alert, Button, Card, Spinner, inputClass } from '@/components/ui'
import type { SavedTemplate } from '@/lib/types'

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function TemplatesPage() {
  const router = useRouter()
  const [templates, setTemplates] = useState<SavedTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [preview, setPreview] = useState<{ name: string; html: string } | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/templates')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTemplates(data.templates ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the saved templates.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return templates
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.placeholders.some((p) => p.toLowerCase().includes(q)),
    )
  }, [templates, query])

  async function openPreview(t: SavedTemplate) {
    setBusyId(t.id)
    try {
      const res = await fetch(`/api/templates?id=${encodeURIComponent(t.id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPreview({ name: t.name, html: data.html })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that template.')
    } finally {
      setBusyId('')
    }
  }

  async function duplicate(t: SavedTemplate) {
    setBusyId(t.id)
    setError('')
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duplicateOf: t.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not duplicate the template.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate the template.')
    } finally {
      setBusyId('')
    }
  }

  async function remove(t: SavedTemplate) {
    if (!confirm(`Delete the template "${t.name}"? This cannot be undone.`)) return
    setBusyId(t.id)
    setError('')
    try {
      const res = await fetch(`/api/templates?id=${encodeURIComponent(t.id)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).error ?? 'Could not delete the template.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the template.')
    } finally {
      setBusyId('')
    }
  }

  async function importHtml(file: File) {
    setError('')
    if (!/\.html?$/i.test(file.name)) {
      setError(`"${file.name}" is not an HTML file. Choose a .html file.`)
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('That HTML file is larger than 5 MB. Check you selected the right file.')
      return
    }
    setImporting(true)
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name.replace(/\.html?$/i, ''),
          mode: 'html',
          html: await file.text(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not import that file.')
      router.push(`/templates/${data.template.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import that file.')
      setImporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl text-brand-700">Templates</h1>
          <p className="mt-1 text-sm text-ink-500">
            Build emails with blocks or HTML, save them, and reuse them in any campaign.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded border border-brand-700 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 ${importing ? 'opacity-50' : ''}`}
          >
            {importing && <Spinner />} Import HTML file
            <input
              type="file"
              accept=".html,.htm"
              disabled={importing}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importHtml(f)
                e.target.value = ''
              }}
            />
          </label>
          <Link
            href="/templates/new"
            className="inline-flex items-center rounded bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900"
          >
            + New template
          </Link>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card
        title={loading ? 'Loading…' : `${shown.length} of ${templates.length} template${templates.length === 1 ? '' : 's'}`}
        actions={
          <input
            className={`${inputClass} w-64`}
            placeholder="Search name, subject, placeholder…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        }
      >
        {!loading && templates.length === 0 ? (
          <p className="text-sm text-ink-500">
            No templates yet. Create one with “New template”, or import a finished HTML file.
          </p>
        ) : !loading && shown.length === 0 ? (
          <p className="text-sm text-ink-500">No template matches “{query}”.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {shown.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-4 py-3">
                <div className="min-w-64 flex-1">
                  <p className="font-semibold text-ink-900">
                    <Link href={`/templates/${t.id}`} className="hover:text-brand-700 hover:underline">
                      {t.name}
                    </Link>
                    <span
                      className={`ml-2 rounded px-2 py-0.5 text-xs font-semibold ${
                        t.mode === 'blocks' ? 'bg-leaf-100 text-leaf-700' : 'bg-brand-50 text-brand-700'
                      }`}
                    >
                      {t.mode === 'blocks' ? 'Designed' : 'HTML'}
                    </span>
                  </p>
                  {t.subject && <p className="mt-0.5 text-sm text-ink-500">Subject: {t.subject}</p>}
                  <p className="mt-0.5 text-xs text-ink-400">
                    Updated {fmt(t.updatedAt)} · created {fmt(t.createdAt)} · {formatBytes(t.sizeBytes)} ·{' '}
                    {t.placeholders.length} placeholder{t.placeholders.length === 1 ? '' : 's'}
                  </p>
                  {t.placeholders.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {t.placeholders.map((p) => (
                        <code key={p} className="rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700">
                          {`{{${p}}}`}
                        </code>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {busyId === t.id && <Spinner className="text-ink-400" />}
                  <Link
                    href={`/templates/${t.id}`}
                    className="rounded border border-brand-700 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                  >
                    Edit
                  </Link>
                  <Button variant="ghost" disabled={busyId === t.id} onClick={() => void openPreview(t)}>
                    Preview
                  </Button>
                  <Button variant="ghost" disabled={busyId === t.id} onClick={() => void duplicate(t)}>
                    Duplicate
                  </Button>
                  <Button variant="ghost" disabled={busyId === t.id} onClick={() => void remove(t)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4">
          <div className="flex h-full w-full max-w-4xl flex-col border border-hairline bg-white">
            <div className="flex items-center justify-between border-b-4 border-leaf-500 bg-brand-700 px-5 py-3">
              <h3 className="font-serif text-white">{preview.name}</h3>
              <button className="text-sm text-white underline" onClick={() => setPreview(null)} type="button">
                Close
              </button>
            </div>
            <iframe title={preview.name} srcDoc={preview.html} sandbox="" className="flex-1 bg-white" />
          </div>
        </div>
      )}
    </div>
  )
}
