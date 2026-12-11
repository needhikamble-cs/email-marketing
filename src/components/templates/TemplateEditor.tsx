'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'

import { IssueList } from '@/components/campaign/IssueList'
import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import {
  BLOCK_LABELS,
  DEFAULT_SETTINGS,
  compileBlocks,
  createBlock,
  newBlockId,
  starterBlocks,
  type Block,
  type BlockType,
  type TemplateSettings,
} from '@/lib/blocks'
import { extractPlaceholders, mergeHtml, mergeText } from '@/lib/placeholders'
import { runPreflight } from '@/lib/preflight'
import type { SavedTemplate } from '@/lib/types'

import { BlockForm, blockSummary } from './BlockForm'
import { ImagePicker, type PickedImage } from '@/components/library/ImagePicker'
import { useTemplateCategories } from '@/components/library/useTemplateCategories'
import { PlaceholderMenu } from './PlaceholderMenu'

type Tab = 'design' | 'html' | 'preview'
const BLOCK_TYPES = Object.keys(BLOCK_LABELS) as BlockType[]

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

/** Inserts text at the cursor of a text box and tells React about it. */
function insertAtCursor(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  el.focus()
  el.setRangeText(text, start, end, 'end')
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** What the HTML editor starts with for a brand-new template: a clean, email-safe shell to type into. */
const HTML_SKELETON = `<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title></title>
</head>
<body style="margin:0;padding:0;background:#eef6f3;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef6f3;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;">
<tr><td style="padding:32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#14231d;">
<h1 style="margin:0 0 12px;font-size:24px;color:#0d6e4a;">Your heading</h1>
<p style="margin:0 0 12px;">Dear {{Client name}},</p>
<p style="margin:0;">Write or paste your message here.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`

export function TemplateEditor({ templateId, initialMode }: { templateId: string; initialMode?: 'html' }) {
  const router = useRouter()
  const isNew = templateId === 'new'
  const startHtml = isNew && initialMode === 'html'

  const [loading, setLoading] = useState(!isNew)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [meta, setMeta] = useState<SavedTemplate | null>(null)
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState('')
  const [mode, setMode] = useState<'blocks' | 'html'>(startHtml ? 'html' : 'blocks')
  const [blocks, setBlocks] = useState<Block[]>(() => (isNew ? starterBlocks() : []))
  const [settings, setSettings] = useState<TemplateSettings>(DEFAULT_SETTINGS)
  const [rawHtml, setRawHtml] = useState(startHtml ? HTML_SKELETON : '')
  const [dirty, setDirty] = useState(false)

  const [tab, setTab] = useState<Tab>(startHtml ? 'html' : 'design')
  const [openId, setOpenId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [showStyle, setShowStyle] = useState(false)

  const activeField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const htmlBox = useRef<HTMLTextAreaElement>(null)
  const [picking, setPicking] = useState(false)
  const { categories } = useTemplateCategories()

  // --- load ---------------------------------------------------------------
  useEffect(() => {
    if (isNew) return
    let cancelled = false
    void fetch(`/api/templates?id=${encodeURIComponent(templateId)}`)
      .then(async (r) => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.error ?? 'Could not load this template.')
        if (cancelled) return
        const t: SavedTemplate = data.template
        setMeta(t)
        setName(t.name)
        setSubject(t.subject ?? '')
        setCategory(t.category ?? '')
        if (t.mode === 'blocks' && Array.isArray(data.blocks)) {
          setMode('blocks')
          setBlocks(data.blocks)
          setSettings({ ...DEFAULT_SETTINGS, ...(data.settings ?? {}) })
          setTab('design')
        } else {
          setMode('html')
          setRawHtml(data.html)
          setTab('html')
        }
      })
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : 'Could not load this template.'))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [isNew, templateId])

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const html = useMemo(
    () => (mode === 'blocks' ? compileBlocks(blocks, settings) : rawHtml),
    [mode, blocks, settings, rawHtml],
  )
  const placeholders = useMemo(() => extractPlaceholders(`${subject}\n${html}`), [subject, html])
  const issues = useMemo(
    () => (html.trim() ? runPreflight({ html, subject: subject.trim() ? subject : undefined }) : []),
    [html, subject],
  )

  // Live preview shows each placeholder as ‹its name› so you can see where it lands.
  const previewHtml = useMemo(() => {
    const sample = Object.fromEntries(placeholders.map((p) => [p, `‹${p}›`]))
    return mergeHtml(html, sample).output
  }, [html, placeholders])
  const previewSubject = useMemo(() => {
    const sample = Object.fromEntries(placeholders.map((p) => [p, `‹${p}›`]))
    return mergeText(subject, sample).output
  }, [subject, placeholders])

  const touch = () => {
    setDirty(true)
    setNotice('')
  }
  const updateBlocks = (next: Block[]) => {
    setBlocks(next)
    touch()
  }

  // --- block operations ---------------------------------------------------
  const addBlock = (type: BlockType, at = blocks.length) => {
    const block = createBlock(type)
    const next = [...blocks]
    next.splice(at, 0, block)
    updateBlocks(next)
    setOpenId(block.id)
  }
  const moveBlock = (id: string, to: number) => {
    const from = blocks.findIndex((b) => b.id === id)
    if (from < 0) return
    const next = [...blocks]
    const [item] = next.splice(from, 1)
    next.splice(to > from ? to - 1 : to, 0, item)
    updateBlocks(next)
  }
  const nudge = (id: string, delta: number) => {
    const i = blocks.findIndex((b) => b.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= blocks.length) return
    const next = [...blocks]
    ;[next[i], next[j]] = [next[j], next[i]]
    updateBlocks(next)
  }
  const duplicateBlock = (id: string) => {
    const i = blocks.findIndex((b) => b.id === id)
    if (i < 0) return
    const copy = { ...blocks[i], id: newBlockId() } as Block
    const next = [...blocks]
    next.splice(i + 1, 0, copy)
    updateBlocks(next)
    setOpenId(copy.id)
  }
  const removeBlock = (id: string) => {
    updateBlocks(blocks.filter((b) => b.id !== id))
    if (openId === id) setOpenId(null)
  }

  // --- drag and drop ------------------------------------------------------
  function onDropAt(e: React.DragEvent, index: number) {
    e.preventDefault()
    const type = e.dataTransfer.getData('application/x-block-type') as BlockType
    const id = e.dataTransfer.getData('application/x-block-id')
    setDropIndex(null)
    if (type && BLOCK_TYPES.includes(type)) addBlock(type, index)
    else if (id) moveBlock(id, index)
  }
  function onCardDragOver(e: React.DragEvent, index: number) {
    e.preventDefault()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setDropIndex(e.clientY < rect.top + rect.height / 2 ? index : index + 1)
  }

  // --- placeholders -------------------------------------------------------
  function insertPlaceholder(nameToInsert: string) {
    const el = activeField.current
    if (!el || !el.isConnected) {
      setNotice('Click inside a text box (subject, heading, text…) first, then insert the placeholder.')
      return
    }
    insertAtCursor(el, `{{${nameToInsert}}}`)
  }

  // --- mode switch, import ------------------------------------------------
  function switchToHtml() {
    if (
      !confirm(
        'Edit the HTML directly?\n\nThe design blocks cannot be brought back afterwards: from now on this template is HTML only.',
      )
    )
      return
    setRawHtml(compileBlocks(blocks, settings))
    setMode('html')
    touch()
  }

  async function importFile(file: File) {
    if (!/\.html?$/i.test(file.name)) {
      setError(`"${file.name}" is not an HTML file.`)
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('That HTML file is larger than 5 MB. Check you selected the right file.')
      return
    }
    if (mode === 'blocks' && blocks.length > 0 && dirty && !confirm('Replace the current design with this HTML file?')) return
    setError('')
    setRawHtml(await file.text())
    setMode('html')
    if (!name.trim()) setName(file.name.replace(/\.html?$/i, ''))
    setTab('html')
    touch()
  }

  // --- save ---------------------------------------------------------------
  async function save() {
    setError('')
    setNotice('')
    if (!name.trim()) {
      setError('Give the template a name before saving.')
      return
    }
    setSaving(true)
    try {
      const payload =
        mode === 'blocks'
          ? { name, subject, category: category || undefined, mode, blocks, settings }
          : { name, subject, category: category || undefined, mode, html: rawHtml }
      const res = await fetch('/api/templates', {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isNew ? payload : { id: templateId, ...payload }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save the template.')
      setDirty(false)
      setMeta(data.template)
      setNotice('Saved.')
      if (isNew) router.replace(`/templates/${data.template.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the template.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-500">
        <Spinner /> Loading template…
      </p>
    )
  }
  if (loadError) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{loadError}</Alert>
        <Link href="/templates" className="text-sm text-brand-700 hover:underline">
          ← Back to templates
        </Link>
      </div>
    )
  }

  const tabButton = (t: Tab, label: string, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setTab(t)}
      className={`border-b-2 px-4 py-2 text-sm font-semibold ${
        tab === t ? 'border-brand-700 text-brand-700' : 'border-transparent text-ink-500 hover:text-ink-900'
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {label}
    </button>
  )

  function insertLibraryImage(img: PickedImage) {
    setPicking(false)
    const tag = `<img src="${img.url}" alt="${img.asset.name.replace(/"/g, '&quot;')}" width="560" style="display:block;border:0;max-width:100%;height:auto;">`
    const el = htmlBox.current
    if (el) insertAtCursor(el, tag)
    else {
      setRawHtml((h) => h + tag)
      touch()
    }
  }

  const previewFrame = (
    <iframe
      title="Live preview"
      srcDoc={previewHtml}
      // No scripts, no forms, no navigation: the HTML is untrusted while editing.
      sandbox=""
      className={`mx-auto block h-[640px] border border-hairline bg-white ${device === 'mobile' ? 'w-[375px]' : 'w-full'}`}
    />
  )

  return (
    <div
      className="space-y-5"
      onFocusCapture={(e) => {
        const t = e.target
        if (
          (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) &&
          t.hasAttribute('data-ph')
        ) {
          activeField.current = t
        }
      }}
    >
      <div>
        <Link href="/templates" className="text-sm text-brand-700 hover:underline">
          ← Email Templates
        </Link>
        <h1 className="mt-1 font-serif text-2xl text-brand-700">{isNew ? (startHtml ? 'New template · HTML editor' : 'New template') : 'Edit template'}</h1>
        {meta && (
          <p className="mt-1 text-xs text-ink-400">
            Created {fmt(meta.createdAt)} · Last saved {fmt(meta.updatedAt)}
          </p>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone={notice === 'Saved.' ? 'success' : 'info'}>{notice}</Alert>}

      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_200px_1.2fr]">
          <Field label="Template name">
            <input
              className={inputClass}
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                touch()
              }}
              placeholder="Regulatory update — monthly"
            />
          </Field>
          <Field label="Category" hint="Where it sits in the gallery.">
            <select
              className={inputClass}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                touch()
              }}
            >
              <option value="">Uncategorised</option>
              {/* A template may carry a category that was deleted since; keep it visible until changed. */}
              {category && !categories.some((c) => c.name === category) && <option value={category}>{category}</option>}
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Default subject line" hint="Used as the starting subject in a campaign. Placeholders work.">
            <input
              data-ph
              className={inputClass}
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value)
                touch()
              }}
              placeholder="{{Client name}}, your monthly compliance update"
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <Spinner />} Save template
          </Button>
          <PlaceholderMenu existing={placeholders} onInsert={insertPlaceholder} />
          <label className="cursor-pointer rounded border border-hairline bg-white px-3 py-1.5 text-sm font-semibold text-ink-700 hover:bg-shell">
            Import HTML file
            <input
              type="file"
              accept=".html,.htm"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importFile(f)
                e.target.value = ''
              }}
            />
          </label>
          {dirty && <span className="text-sm font-semibold text-amber-700">Unsaved changes</span>}
          <span className="ml-auto text-xs text-ink-400">
            {placeholders.length} placeholder{placeholders.length === 1 ? '' : 's'} ·{' '}
            {(new Blob([html]).size / 1024).toFixed(1)} KB
          </span>
        </div>
      </Card>

      <IssueList issues={issues} />

      <div className="flex border-b border-hairline">
        {tabButton('design', 'Design', mode === 'html')}
        {tabButton('html', 'HTML')}
        {tabButton('preview', 'Preview')}
        {mode === 'html' && (
          <span className="ml-3 self-center text-xs text-ink-400">
            HTML-only template — the Design tab is not available.
          </span>
        )}
      </div>

      {/* ---------------------------------------------------------------- Design */}
      {tab === 'design' && mode === 'blocks' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Card title="Add a block" subtitle="Drag onto the email, or click to add at the end.">
              <div className="flex flex-wrap gap-2">
                {BLOCK_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-block-type', type)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    onClick={() => addBlock(type)}
                    className="cursor-grab rounded border border-hairline bg-white px-3 py-1.5 text-sm font-semibold text-ink-700 hover:border-brand-700 hover:text-brand-700"
                  >
                    + {BLOCK_LABELS[type]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowStyle((v) => !v)}
                className="mt-4 text-sm font-semibold text-brand-700 hover:underline"
              >
                {showStyle ? 'Hide' : 'Show'} style settings
              </button>
              {showStyle && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Brand colour (headings, buttons)">
                    <input
                      type="color"
                      className="h-10 w-full cursor-pointer"
                      value={settings.brandColor}
                      onChange={(e) => {
                        setSettings({ ...settings, brandColor: e.target.value })
                        touch()
                      }}
                    />
                  </Field>
                  <Field label="Background colour">
                    <input
                      type="color"
                      className="h-10 w-full cursor-pointer"
                      value={settings.backgroundColor}
                      onChange={(e) => {
                        setSettings({ ...settings, backgroundColor: e.target.value })
                        touch()
                      }}
                    />
                  </Field>
                  <Field label="Font">
                    <select
                      className={inputClass}
                      value={settings.fontFamily}
                      onChange={(e) => {
                        setSettings({ ...settings, fontFamily: e.target.value as 'sans' | 'serif' })
                        touch()
                      }}
                    >
                      <option value="sans">Arial (clean)</option>
                      <option value="serif">Georgia (formal)</option>
                    </select>
                  </Field>
                  <Field label="Email width">
                    <select
                      className={inputClass}
                      value={settings.contentWidth}
                      onChange={(e) => {
                        setSettings({ ...settings, contentWidth: Number(e.target.value) })
                        touch()
                      }}
                    >
                      <option value={560}>Narrow (560 px)</option>
                      <option value={600}>Standard (600 px)</option>
                      <option value={640}>Wide (640 px)</option>
                    </select>
                  </Field>
                </div>
              )}
            </Card>

            <div
              onDragOver={(e) => {
                if (blocks.length === 0) {
                  e.preventDefault()
                  setDropIndex(0)
                }
              }}
              onDrop={(e) => onDropAt(e, dropIndex ?? blocks.length)}
              onDragLeave={() => setDropIndex(null)}
              className="space-y-0"
            >
              {blocks.length === 0 && (
                <div className="border-2 border-dashed border-hairline px-4 py-10 text-center text-sm text-ink-400">
                  Drag a block here, or click one above.
                </div>
              )}
              {blocks.map((block, index) => {
                const open = openId === block.id
                return (
                  <div key={block.id}>
                    <div className={`h-1.5 ${dropIndex === index ? 'bg-brand-700' : ''}`} />
                    <div
                      id={`card-${block.id}`}
                      onDragOver={(e) => onCardDragOver(e, index)}
                      onDrop={(e) => onDropAt(e, dropIndex ?? index)}
                      className={`border bg-white ${open ? 'border-brand-700' : 'border-hairline'}`}
                    >
                      <div className="flex items-center gap-2 px-3 py-2">
                        <span
                          draggable
                          title="Drag to move"
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/x-block-id', block.id)
                            e.dataTransfer.effectAllowed = 'move'
                            const card = document.getElementById(`card-${block.id}`)
                            if (card) e.dataTransfer.setDragImage(card, 12, 12)
                          }}
                          className="cursor-grab px-1 text-lg leading-none text-ink-400 select-none"
                        >
                          ⠿
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenId(open ? null : block.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="text-xs font-semibold tracking-wide text-brand-700 uppercase">
                            {BLOCK_LABELS[block.type]}
                          </span>
                          <span className="ml-2 truncate text-sm text-ink-500">{blockSummary(block)}</span>
                        </button>
                        <button type="button" title="Move up" disabled={index === 0} onClick={() => nudge(block.id, -1)} className="px-1.5 text-ink-500 hover:text-ink-900 disabled:opacity-30">↑</button>
                        <button type="button" title="Move down" disabled={index === blocks.length - 1} onClick={() => nudge(block.id, 1)} className="px-1.5 text-ink-500 hover:text-ink-900 disabled:opacity-30">↓</button>
                        <button type="button" title="Duplicate" onClick={() => duplicateBlock(block.id)} className="px-1.5 text-sm text-ink-500 hover:text-ink-900">⧉</button>
                        <button type="button" title="Delete" onClick={() => removeBlock(block.id)} className="px-1.5 text-red-700 hover:text-red-900">✕</button>
                      </div>
                      {open && (
                        <div className="border-t border-hairline px-4 py-4">
                          <BlockForm
                            block={block}
                            onChange={(b) => updateBlocks(blocks.map((x) => (x.id === b.id ? b : x)))}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
              {blocks.length > 0 && (
                <div
                  className={`h-6 ${dropIndex === blocks.length ? 'border-t-4 border-brand-700' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDropIndex(blocks.length)
                  }}
                  onDrop={(e) => onDropAt(e, blocks.length)}
                />
              )}
            </div>
          </div>

          <div className="lg:sticky lg:top-4 lg:self-start">
            <Card
              title="Live preview"
              subtitle="Placeholders show as ‹name›. Real values are filled in when you send."
              actions={
                <div className="flex gap-1">
                  <Button variant={device === 'desktop' ? 'primary' : 'secondary'} onClick={() => setDevice('desktop')}>
                    Desktop
                  </Button>
                  <Button variant={device === 'mobile' ? 'primary' : 'secondary'} onClick={() => setDevice('mobile')}>
                    Mobile
                  </Button>
                </div>
              }
            >
              {previewFrame}
            </Card>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ HTML */}
      {tab === 'html' && (
        <Card
          title="Raw HTML"
          subtitle={
            mode === 'blocks'
              ? 'This is the HTML your design produces. It is read-only while you use the Design tab.'
              : 'Edit the HTML directly. {{Placeholders}} are merged for each client.'
          }
          actions={
            mode === 'blocks' ? (
              <Button variant="secondary" onClick={switchToHtml}>
                Edit HTML directly…
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setPicking(true)}>
                Insert image from Library
              </Button>
            )
          }
        >
          <div className="grid gap-5 lg:grid-cols-2">
            <textarea
              ref={htmlBox}
              data-ph
              spellCheck={false}
              readOnly={mode === 'blocks'}
              rows={28}
              className={`${inputClass} font-mono text-xs leading-relaxed ${mode === 'blocks' ? 'bg-shell' : ''}`}
              value={html}
              onChange={(e) => {
                setRawHtml(e.target.value)
                touch()
              }}
            />
            <div>{previewFrame}</div>
          </div>
        </Card>
      )}

      {picking && <ImagePicker onClose={() => setPicking(false)} onPick={insertLibraryImage} />}

      {/* --------------------------------------------------------------- Preview */}
      {tab === 'preview' && (
        <Card
          title="Preview"
          subtitle={
            <>
              Subject: <strong>{previewSubject || '(no default subject)'}</strong>
            </>
          }
          actions={
            <div className="flex gap-1">
              <Button variant={device === 'desktop' ? 'primary' : 'secondary'} onClick={() => setDevice('desktop')}>
                Desktop
              </Button>
              <Button variant={device === 'mobile' ? 'primary' : 'secondary'} onClick={() => setDevice('mobile')}>
                Mobile
              </Button>
            </div>
          }
        >
          {previewFrame}
          <p className="mt-3 text-xs text-ink-400">
            Email clients differ (Outlook especially). Always send yourself a test from the Campaign
            page before a real send.
          </p>
        </Card>
      )}
    </div>
  )
}
