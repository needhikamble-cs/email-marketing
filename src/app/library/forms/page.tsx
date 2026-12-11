'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { FormEditor } from '@/components/library/FormEditor'
import { HtmlThumb } from '@/components/library/HtmlThumb'
import { ConfirmDialog, EmptyState, Modal, SearchBox, ViewToggle, copyText, useToast, useViewMode } from '@/components/library/kit'
import { Menu, MenuItem } from '@/components/lists/Menu'
import { Alert, Pill, Spinner, PageTitle, buttonClass, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtDate, fmtNum } from '@/lib/format'
import { FORM_KINDS, STARTER_FORMS, buildFormHtml, buildFormPreviewDoc, type FormDraft, type FormKind, type FormTemplate } from '@/lib/forms'

type Editing = { mode: 'new' | 'edit'; id?: string; draft: FormDraft } | null
const kindLabel = (k: FormKind) => FORM_KINDS.find((x) => x.id === k)?.label ?? k
const KIND_TONE: Record<FormKind, 'green' | 'blue' | 'violet'> = { signup: 'green', subscription: 'blue', contact: 'violet' }

export default function FormTemplatesPage() {
  const [items, setItems] = useState<FormTemplate[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<'all' | FormKind>('all')
  const [sort, setSort] = useState<'updated' | 'name' | 'oldest'>('updated')
  const [view, setView] = useViewMode('forms')
  const [editing, setEditing] = useState<Editing>(null)
  const [editError, setEditError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<FormTemplate | null>(null)
  const [previewing, setPreviewing] = useState<FormTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/library/forms')
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'Could not load forms.')
      setItems(j.forms)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load forms.')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: items?.length ?? 0 }
    for (const f of items ?? []) m[f.kind] = (m[f.kind] ?? 0) + 1
    return m
  }, [items])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (items ?? []).filter((f) => (kind === 'all' || f.kind === kind) && (!q || f.name.toLowerCase().includes(q) || f.title.toLowerCase().includes(q)))
    return [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : sort === 'oldest' ? a.createdAt.localeCompare(b.createdAt) : b.updatedAt.localeCompare(a.updatedAt)))
  }, [items, query, kind, sort])

  const open = (mode: 'new' | 'edit', draft: FormDraft, id?: string) => {
    setEditError('')
    setEditing({ mode, id, draft })
  }

  async function save(draft: FormDraft) {
    if (!editing) return
    setSaving(true)
    setEditError('')
    try {
      const res = await fetch('/api/library/forms', {
        method: editing.mode === 'edit' ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing.mode === 'edit' ? { id: editing.id, ...draft } : draft),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'Could not save the form.')
      setEditing(null)
      await load()
      toast.show(editing.mode === 'edit' ? 'Form saved.' : 'Form created.')
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save the form.')
    } finally {
      setSaving(false)
    }
  }

  async function duplicate(f: FormTemplate) {
    try {
      const res = await fetch('/api/library/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ duplicateOf: f.id }) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error)
      await load()
      toast.show(`Duplicated “${f.name}”.`)
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not duplicate.', 'bad')
    }
  }

  async function remove(f: FormTemplate) {
    setBusy(true)
    try {
      const res = await fetch(`/api/library/forms?id=${encodeURIComponent(f.id)}`, { method: 'DELETE' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error ?? 'Could not delete.')
      setDeleting(null)
      await load()
      toast.show(`Deleted “${f.name}”.`)
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not delete.', 'bad')
    } finally {
      setBusy(false)
    }
  }

  const menu = (f: FormTemplate) => (
    <Menu fixed align="right" ariaLabel={`More actions for ${f.name}`} menuClassName="w-52 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]" className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100" label={<ZIcon d={ZP.dots} size={20} strokeWidth={2.6} />}>
      {(close) => (
        <>
          <MenuItem onClick={() => { close(); open('edit', f, f.id) }}>Edit</MenuItem>
          <MenuItem onClick={() => { close(); setPreviewing(f) }}>Preview and code</MenuItem>
          <MenuItem onClick={async () => { close(); toast.show((await copyText(buildFormHtml(f))) ? 'Embed code copied.' : 'Could not copy the code.', 'ok') }}>Copy embed code</MenuItem>
          <MenuItem onClick={() => { close(); void duplicate(f) }}>Duplicate</MenuItem>
          <div className="my-1 border-t border-hairline" />
          <MenuItem danger onClick={() => { close(); setDeleting(f) }}>Delete</MenuItem>
        </>
      )}
    </Menu>
  )

  return (
    <div>
      <PageTitle
        title="Form Templates"
        subtitle="Design sign-up, subscription and contact forms, preview them live, and copy the code for your website."
        actions={
          <button type="button" className={buttonClass('primary')} onClick={() => open('new', STARTER_FORMS[0].make())}>
            <ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> New form
          </button>
        }
      />

      <div className="mb-5">
        <Alert tone="info" title="Design and code only">
          This page gives you the form design and its HTML. It does not collect what people type: point the form at your own form handler.
        </Alert>
      </div>
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}

      <section className="mb-8" aria-labelledby="form-starters">
        <h2 id="form-starters" className="mb-3 text-[15px] font-bold text-ink-900">Start from a ready-made form</h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {STARTER_FORMS.map((s) => {
            const draft = s.make()
            return (
              <li key={s.key} className="card flex min-w-0 flex-col overflow-hidden">
                <button type="button" onClick={() => open('new', s.make())} aria-label={`Use ${draft.name}`} className="block h-44 overflow-hidden border-b border-hairline bg-ice-50">
                  <HtmlThumb html={buildFormPreviewDoc(draft)} name={draft.name} width={520} />
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="flex flex-wrap items-center gap-2 text-[14px] font-bold text-ink-900">{draft.name} <Pill tone={KIND_TONE[draft.kind]}>{kindLabel(draft.kind)}</Pill></h3>
                  <p className="mt-1 text-[13px] text-ink-500">{s.blurb}</p>
                  <button type="button" className="mt-auto pt-3 text-left text-sm font-semibold text-brand-700 hover:underline" onClick={() => open('new', s.make())}>Use this form →</button>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by type">
          {(['all', ...FORM_KINDS.map((k) => k.id)] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${kind === k ? 'bg-brand-700 text-white' : 'bg-white text-ink-700 ring-1 ring-hairline hover:bg-ice-100'}`}>
              {k === 'all' ? 'All' : kindLabel(k)} <span className={kind === k ? 'text-white/75' : 'text-ink-400'}>{fmtNum(counts[k] ?? 0)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={query} onChange={setQuery} placeholder="Search forms…" label="Search forms" />
          <select className={`${inputClass} !w-auto`} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort forms">
            <option value="updated">Recently updated</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A to Z</option>
          </select>
          <ViewToggle value={view} onChange={setView} />
        </div>
      </div>

      {items === null && !error ? (
        <p className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</p>
      ) : items && items.length === 0 ? (
        <EmptyState icon={ZP.form} title="No forms saved yet" action={<button type="button" className={buttonClass('primary')} onClick={() => open('new', STARTER_FORMS[0].make())}><ZIcon d={ZP.plus} size={16} /> New form</button>}>
          Pick one of the ready-made forms above, or start a new one.
        </EmptyState>
      ) : shown.length === 0 ? (
        <div className="card px-6 py-10 text-center text-sm text-ink-500">No form matches this search or filter.</div>
      ) : view === 'grid' ? (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((f) => (
            <li key={f.id} className="card flex min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-[var(--shadow-pop)]">
              <button type="button" onClick={() => open('edit', f, f.id)} aria-label={`Edit ${f.name}`} className="block h-52 overflow-hidden border-b border-hairline bg-ice-50">
                <HtmlThumb html={buildFormPreviewDoc(f)} name={f.name} width={520} />
              </button>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink-900" title={f.name}>{f.name}</h3>
                  {menu(f)}
                </div>
                <p className="mt-1.5"><Pill tone={KIND_TONE[f.kind]}>{kindLabel(f.kind)}</Pill></p>
                <p className="mt-auto pt-3 text-xs text-ink-400">{f.fields.length} field{f.fields.length === 1 ? '' : 's'} · Updated {fmtDate(f.updatedAt)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-hairline">
            {shown.map((f) => (
              <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_36px] items-center gap-4 px-4 py-3 hover:bg-ice-50 md:grid-cols-[minmax(0,1.4fr)_150px_90px_110px_36px]">
                <div className="min-w-0">
                  <button type="button" onClick={() => open('edit', f, f.id)} className="block max-w-full truncate text-left text-sm font-bold text-ink-900 hover:text-brand-700 hover:underline" title={f.name}>{f.name}</button>
                  <p className="truncate text-xs text-ink-500 md:hidden">{kindLabel(f.kind)} · {fmtDate(f.updatedAt)}</p>
                  <p className="hidden truncate text-xs text-ink-400 md:block">{f.title}</p>
                </div>
                <span className="hidden md:block"><Pill tone={KIND_TONE[f.kind]}>{kindLabel(f.kind)}</Pill></span>
                <span className="hidden text-sm text-ink-700 md:block">{f.fields.length} fields</span>
                <span className="hidden text-sm text-ink-700 md:block">{fmtDate(f.updatedAt)}</span>
                {menu(f)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <FormEditor key={editing.id ?? `new-${editing.draft.name}`} title={editing.mode === 'edit' ? 'Edit form' : 'New form'} initial={editing.draft} saving={saving} error={editError} onSave={(d) => void save(d)} onClose={() => setEditing(null)} onToast={toast.show} />
      )}

      {previewing && (
        <Modal size="lg" title={previewing.name} onClose={() => setPreviewing(null)} footer={
          <>
            <button type="button" className={buttonClass('secondary')} onClick={() => setPreviewing(null)}>Close</button>
            <button type="button" className={buttonClass('primary')} onClick={async () => toast.show((await copyText(buildFormHtml(previewing))) ? 'Embed code copied.' : 'Could not copy the code.', 'ok')}><ZIcon d={ZP.copy} size={16} /> Copy embed code</button>
          </>
        }>
          <div className="grid gap-4 md:grid-cols-2">
            <iframe title={`Preview of ${previewing.name}`} srcDoc={buildFormPreviewDoc(previewing)} sandbox="" className="h-[420px] w-full rounded-xl border border-hairline bg-ice-100" />
            <textarea readOnly aria-label="Embed code" className={`${inputClass} h-[420px] font-mono text-xs`} value={buildFormHtml(previewing)} onFocus={(e) => e.currentTarget.select()} />
          </div>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog title="Delete this form?" confirmLabel="Delete form" busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void remove(deleting)}>
          <p>“{deleting.name}” will be removed from the Library. This cannot be undone.</p>
          <p className="text-ink-500">A copy of its code that you already pasted on a website keeps working as it is.</p>
        </ConfirmDialog>
      )}
      {toast.node}
    </div>
  )
}
