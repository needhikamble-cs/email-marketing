'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { ConfirmDialog, EmptyState, SearchBox, ViewToggle, useToast, useViewMode } from '@/components/library/kit'
import { WorkflowEditor } from '@/components/library/WorkflowEditor'
import { Menu, MenuItem } from '@/components/lists/Menu'
import { Alert, Pill, Spinner, PageTitle, buttonClass, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtDate, fmtNum } from '@/lib/format'
import { BUILT_IN_WORKFLOWS, describeTrigger, type WorkflowDraft, type WorkflowTemplate } from '@/lib/workflows'

const BLANK: WorkflowDraft = { name: '', description: '', trigger: { type: 'manual', detail: '' }, steps: [] }

type Editing = { mode: 'new' | 'edit'; id?: string; draft: WorkflowDraft } | null

/** A small picture of the flow: dots joined by a line, one per step. */
function Chain({ w }: { w: Pick<WorkflowTemplate, 'steps'> }) {
  return (
    <ol className="flex flex-wrap items-center gap-y-1.5" aria-label="Steps">
      <li className="flex items-center"><span className="rounded-full bg-brand-700 px-2.5 py-1 text-[11px] font-bold text-white">Start</span></li>
      {w.steps.map((s) => (
        <li key={s.id} className="flex items-center">
          <span className="mx-1 h-0.5 w-3 bg-brand-200" aria-hidden />
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${s.type === 'send_email' ? 'bg-leaf-100 text-leaf-700' : s.type === 'wait' ? 'bg-amber-100 text-amber-800' : s.type === 'condition' ? 'bg-violet-100 text-violet-800' : 'bg-ice-200 text-teal-600'}`}>
            {s.type === 'send_email' ? 'Email' : s.type === 'wait' ? `Wait ${s.amount ?? 1}${(s.unit ?? 'days') === 'days' ? 'd' : 'h'}` : s.type === 'condition' ? 'Check' : s.type === 'add_to_list' ? 'List' : 'Topic'}
          </span>
        </li>
      ))}
    </ol>
  )
}

export default function WorkflowTemplatesPage() {
  const [items, setItems] = useState<WorkflowTemplate[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'updated' | 'name' | 'oldest'>('updated')
  const [view, setView] = useViewMode('workflows')
  const [editing, setEditing] = useState<Editing>(null)
  const [editError, setEditError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<WorkflowTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/library/workflows')
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'Could not load workflows.')
      setItems(j.workflows)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load workflows.')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (items ?? []).filter((w) => !q || w.name.toLowerCase().includes(q) || w.description.toLowerCase().includes(q) || describeTrigger(w.trigger).toLowerCase().includes(q))
    return [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) : sort === 'oldest' ? a.createdAt.localeCompare(b.createdAt) : b.updatedAt.localeCompare(a.updatedAt)))
  }, [items, query, sort])

  async function save(draft: WorkflowDraft) {
    if (!editing) return
    setSaving(true)
    setEditError('')
    try {
      const res = await fetch('/api/library/workflows', {
        method: editing.mode === 'edit' ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing.mode === 'edit' ? { id: editing.id, ...draft } : draft),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'Could not save the workflow.')
      setEditing(null)
      await load()
      toast.show(editing.mode === 'edit' ? 'Workflow saved.' : 'Workflow created.')
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save the workflow.')
    } finally {
      setSaving(false)
    }
  }

  async function duplicate(w: WorkflowTemplate) {
    try {
      const res = await fetch('/api/library/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ duplicateOf: w.id }) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error)
      await load()
      toast.show(`Duplicated “${w.name}”.`)
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not duplicate.', 'bad')
    }
  }

  async function remove(w: WorkflowTemplate) {
    setBusy(true)
    try {
      const res = await fetch(`/api/library/workflows?id=${encodeURIComponent(w.id)}`, { method: 'DELETE' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error ?? 'Could not delete.')
      setDeleting(null)
      await load()
      toast.show(`Deleted “${w.name}”.`)
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not delete.', 'bad')
    } finally {
      setBusy(false)
    }
  }

  const open = (mode: 'new' | 'edit', draft: WorkflowDraft, id?: string) => {
    setEditError('')
    setEditing({ mode, id, draft })
  }

  const menu = (w: WorkflowTemplate) => (
    <Menu fixed align="right" ariaLabel={`More actions for ${w.name}`} menuClassName="w-48 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]" className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100" label={<ZIcon d={ZP.dots} size={20} strokeWidth={2.6} />}>
      {(close) => (
        <>
          <MenuItem onClick={() => { close(); open('edit', w, w.id) }}>Edit</MenuItem>
          <MenuItem onClick={() => { close(); void duplicate(w) }}>Duplicate</MenuItem>
          <div className="my-1 border-t border-hairline" />
          <MenuItem danger onClick={() => { close(); setDeleting(w) }}>Delete</MenuItem>
        </>
      )}
    </Menu>
  )

  return (
    <div>
      <PageTitle
        title="Workflow Templates"
        subtitle="Plan a follow-up journey: when it starts, which emails go out, how long to wait, and who carries on."
        actions={
          <button type="button" className={buttonClass('primary')} onClick={() => open('new', BLANK)}>
            <ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> New workflow
          </button>
        }
      />

      <div className="mb-5">
        <Alert tone="info" title="Saved plans only">
          Workflows here are blueprints. Saving one does not send any email or change any contact. Automatic running is not switched on yet.
        </Alert>
      </div>
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}

      <section className="mb-8" aria-labelledby="examples">
        <h2 id="examples" className="mb-3 text-[15px] font-bold text-ink-900">Ready-made examples</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {BUILT_IN_WORKFLOWS.map((b) => (
            <li key={b.key} className="card flex min-w-0 flex-col p-4">
              <h3 className="text-[14px] font-bold text-ink-900">{b.name}</h3>
              <p className="mt-1 text-[13px] text-ink-500">{b.description}</p>
              <div className="mt-3"><Chain w={b} /></div>
              <button type="button" className="mt-auto pt-4 text-left text-sm font-semibold text-brand-700 hover:underline" onClick={() => open('new', { name: b.name, description: b.description, trigger: { ...b.trigger }, steps: b.steps.map((s, i) => ({ ...s, id: `${b.key}-${i}-${Date.now().toString(36)}` })) })}>
                Use this example →
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-ink-900">Your workflows {items && <span className="ml-1 text-sm font-semibold text-ink-400">{fmtNum(items.length)}</span>}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={query} onChange={setQuery} placeholder="Search workflows…" label="Search workflows" />
          <select className={`${inputClass} !w-auto`} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort workflows">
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
        <EmptyState icon={ZP.workflow} title="No workflows saved yet" action={<button type="button" className={buttonClass('primary')} onClick={() => open('new', BLANK)}><ZIcon d={ZP.plus} size={16} /> New workflow</button>}>
          Start from one of the examples above, or build your own from scratch.
        </EmptyState>
      ) : shown.length === 0 ? (
        <div className="card px-6 py-10 text-center text-sm text-ink-500">No workflow matches this search.</div>
      ) : view === 'grid' ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((w) => (
            <li key={w.id} className="card flex min-w-0 flex-col p-5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[15px] font-bold text-ink-900" title={w.name}>{w.name}</h3>
                  <p className="mt-0.5 truncate text-xs text-ink-500">{describeTrigger(w.trigger)}</p>
                </div>
                {menu(w)}
              </div>
              {w.description && <p className="mt-2 line-clamp-2 text-[13px] text-ink-500">{w.description}</p>}
              <div className="mt-3"><Chain w={w} /></div>
              <p className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs text-ink-400">
                <span>{w.steps.length} step{w.steps.length === 1 ? '' : 's'} · Updated {fmtDate(w.updatedAt)}</span>
                <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => open('edit', w, w.id)}>Edit</button>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-hairline">
            {shown.map((w) => (
              <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_36px] items-center gap-4 px-4 py-3 hover:bg-ice-50 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_100px_110px_36px]">
                <div className="min-w-0">
                  <button type="button" onClick={() => open('edit', w, w.id)} className="block max-w-full truncate text-left text-sm font-bold text-ink-900 hover:text-brand-700 hover:underline" title={w.name}>{w.name}</button>
                  <p className="truncate text-xs text-ink-500">{describeTrigger(w.trigger)}</p>
                </div>
                <div className="hidden md:block"><Chain w={w} /></div>
                <span className="hidden md:block"><Pill tone="blue">{w.steps.length} steps</Pill></span>
                <span className="hidden text-sm text-ink-700 md:block">{fmtDate(w.updatedAt)}</span>
                {menu(w)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <WorkflowEditor
          key={editing.id ?? 'new'}
          title={editing.mode === 'edit' ? 'Edit workflow' : 'New workflow'}
          initial={editing.draft}
          saving={saving}
          error={editError}
          onSave={(d) => void save(d)}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog title="Delete this workflow?" confirmLabel="Delete workflow" busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => void remove(deleting)}>
          <p>“{deleting.name}” and its {deleting.steps.length} step{deleting.steps.length === 1 ? '' : 's'} will be removed. This cannot be undone.</p>
          <p className="text-ink-500">Your email templates, lists and topics are not touched.</p>
        </ConfirmDialog>
      )}
      {toast.node}
    </div>
  )
}
