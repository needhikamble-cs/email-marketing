'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { formatBytes } from '@/components/campaign/state'
import { CategoryManager } from '@/components/library/CategoryManager'
import { HtmlThumb } from '@/components/library/HtmlThumb'
import { ConfirmDialog, EmptyState, Modal, SearchBox, ViewToggle, useToast, useViewMode } from '@/components/library/kit'
import { useTemplateCategories } from '@/components/library/useTemplateCategories'
import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { Alert, Pill, Spinner, PageTitle, buttonClass, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtDate, fmtNum } from '@/lib/format'
import { UNCATEGORISED_TEMPLATE, categoryTone } from '@/lib/templateCategories'
import type { SavedTemplate } from '@/lib/types'

const SORTS = [
  { id: 'updated', label: 'Recently updated' },
  { id: 'created', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'name', label: 'Name A to Z' },
  { id: 'nameDesc', label: 'Name Z to A' },
] as const
type SortId = (typeof SORTS)[number]['id']

export default function TemplatesPage() {
  const router = useRouter()
  const [templates, setTemplates] = useState<SavedTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [preview, setPreview] = useState<{ name: string; html: string } | null>(null)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<string>('all')
  const [sort, setSort] = useState<SortId>('updated')
  const [view, setView] = useViewMode('email-templates')
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const [deleting, setDeleting] = useState<SavedTemplate | null>(null)
  const [managing, setManaging] = useState(false)
  const { categories, reload: reloadCategories } = useTemplateCategories()
  const toast = useToast()

  const load = useCallback(async () => {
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

  const catOf = (t: SavedTemplate) => t.category || UNCATEGORISED_TEMPLATE
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: templates.length }
    for (const t of templates) m[catOf(t)] = (m[catOf(t)] ?? 0) + 1
    return m
  }, [templates])

  // A category chosen in the filter may be deleted or renamed in the manager: fall back to All.
  useEffect(() => {
    if (cat !== 'all' && cat !== UNCATEGORISED_TEMPLATE && categories.length > 0 && !categories.some((c) => c.name === cat)) setCat('all')
  }, [categories, cat])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = templates.filter(
      (t) =>
        (cat === 'all' || catOf(t) === cat) &&
        (!q || t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q) || catOf(t).toLowerCase().includes(q) || t.placeholders.some((p) => p.toLowerCase().includes(q))),
    )
    const by: Record<SortId, (a: SavedTemplate, b: SavedTemplate) => number> = {
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      created: (a, b) => b.createdAt.localeCompare(a.createdAt),
      oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
      name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }),
      nameDesc: (a, b) => b.name.localeCompare(a.name, undefined, { sensitivity: 'base', numeric: true }),
    }
    return [...list].sort(by[sort])
  }, [templates, query, cat, sort])

  async function run<T>(id: string, fn: () => Promise<T>, fail: string) {
    setBusyId(id)
    setError('')
    try {
      return await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : fail)
    } finally {
      setBusyId('')
    }
  }

  const call = async (init: RequestInit & { url?: string }, fail: string) => {
    const res = await fetch(init.url ?? '/api/templates', init)
    const data = await res.json()
    if (!res.ok) throw new Error(data.error ?? fail)
    return data
  }
  const post = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  const openPreview = (t: SavedTemplate) =>
    run(t.id, async () => {
      const data = await call({ url: `/api/templates?id=${encodeURIComponent(t.id)}` }, 'Could not open that template.')
      setDevice('desktop')
      setPreview({ name: t.name, html: data.html })
    }, 'Could not open that template.')

  const duplicate = (t: SavedTemplate) =>
    run(t.id, async () => {
      await call(post('POST', { duplicateOf: t.id }), 'Could not duplicate the template.')
      await Promise.all([load(), reloadCategories()])
      toast.show(`Duplicated “${t.name}”.`)
    }, 'Could not duplicate the template.')

  const confirmDelete = (t: SavedTemplate) =>
    run(t.id, async () => {
      await call({ method: 'DELETE', url: `/api/templates?id=${encodeURIComponent(t.id)}` }, 'Could not delete the template.')
      setDeleting(null)
      await Promise.all([load(), reloadCategories()])
      toast.show(`Deleted “${t.name}”.`)
    }, 'Could not delete the template.')

  const setCategory = (t: SavedTemplate, category: string | null) =>
    run(t.id, async () => {
      await call(post('PATCH', { id: t.id, category }), 'Could not change the category.')
      await Promise.all([load(), reloadCategories()])
      toast.show(category ? `Moved to ${category}.` : 'Category removed.')
    }, 'Could not change the category.')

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
      const data = await call(post('POST', { name: file.name.replace(/\.html?$/i, ''), mode: 'html', html: await file.text() }), 'Could not import that file.')
      router.push(`/templates/${data.template.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import that file.')
      setImporting(false)
    }
  }

  const chipNames = [...categories.map((c) => c.name)]
  const chips = ['all', ...chipNames, ...((counts[UNCATEGORISED_TEMPLATE] ?? 0) > 0 ? [UNCATEGORISED_TEMPLATE] : [])]

  const rowMenu = (t: SavedTemplate) => (
    <Menu
      fixed
      align="right"
      ariaLabel={`More actions for ${t.name}`}
      menuClassName="w-52 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
      className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100"
      label={<ZIcon d={ZP.dots} size={20} strokeWidth={2.6} />}
    >
      {(close) => (
        <>
          <MenuItem to={`/templates/${t.id}`} onClick={close}>Edit</MenuItem>
          <MenuItem onClick={() => { close(); void openPreview(t) }}>Preview</MenuItem>
          <MenuItem onClick={() => { close(); void duplicate(t) }}>Duplicate</MenuItem>
          <MenuHeading>Category</MenuHeading>
          {categories.map((c) => (
            <MenuItem key={c.id} onClick={() => { close(); void setCategory(t, c.name) }}>
              {t.category === c.name ? '✓ ' : ''}{c.name}
            </MenuItem>
          ))}
          {t.category && <MenuItem onClick={() => { close(); void setCategory(t, null) }}>Remove category</MenuItem>}
          <div className="my-1 border-t border-hairline" />
          <MenuItem danger onClick={() => { close(); setDeleting(t) }}>Delete</MenuItem>
        </>
      )}
    </Menu>
  )

  return (
    <div>
      <PageTitle
        title="Email Templates"
        subtitle="Every saved email design. Edit one, preview it, copy it, or use it in a campaign."
        actions={
          <>
            <label className={`${buttonClass('secondary')} cursor-pointer ${importing ? 'opacity-50' : ''}`}>
              {importing ? <Spinner /> : <ZIcon d={ZP.upload} size={16} />} Import HTML file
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
            <Menu
              align="right"
              ariaLabel="Create using"
              menuClassName="w-80 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)] !p-1.5"
              className={buttonClass('primary')}
              label={
                <>
                  <ZIcon d={ZP.plus} size={16} strokeWidth={2.4} /> Create using <ZIcon d={ZP.chevronDown} size={14} strokeWidth={2.2} />
                </>
              }
            >
              {(close) => (
                <>
                  <CreateOption to="/templates/basic" icon={ZP.grid} title="Basic templates" text="Simple layouts you build with blocks." onClick={close} />
                  <CreateOption to="/templates/predesigned" icon={ZP.star} title="Pre-designed templates" text="Finished professional designs to start from." onClick={close} />
                  <CreateOption to="/templates/new?mode=html" icon={ZP.code} title="HTML editor" text="Write or paste your own HTML." onClick={close} />
                </>
              )}
            </Menu>
          </>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {/* filters */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Filter by category">
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${cat === c ? 'bg-brand-700 text-white' : 'bg-white text-ink-700 ring-1 ring-hairline hover:bg-ice-100'}`}
            >
              {c === 'all' ? 'All' : c} <span className={cat === c ? 'text-white/75' : 'text-ink-400'}>{fmtNum(counts[c] ?? 0)}</span>
            </button>
          ))}
          <button type="button" onClick={() => setManaging(true)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand-700 hover:bg-brand-50">
            <ZIcon d={ZP.tag} size={14} /> Manage categories
          </button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <SearchBox value={query} onChange={setQuery} placeholder="Search templates…" label="Search templates" />
          <select className={`${inputClass} !w-auto`} value={sort} onChange={(e) => setSort(e.target.value as SortId)} aria-label="Sort templates">
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <ViewToggle value={view} onChange={setView} />
        </div>
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-ink-500">
          <Spinner /> Loading…
        </p>
      ) : templates.length === 0 ? (
        <EmptyState icon={ZP.library} title="No saved templates yet" action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/templates/basic" className={buttonClass('secondary')}>Basic templates</Link>
            <Link href="/templates/predesigned" className={buttonClass('primary')}>Pre-designed templates</Link>
            <Link href="/templates/new?mode=html" className={buttonClass('secondary')}>HTML editor</Link>
          </div>
        }>
          Pick a starting point with “Create using”, or import a finished HTML file.
        </EmptyState>
      ) : shown.length === 0 ? (
        <div className="card px-6 py-10 text-center text-sm text-ink-500">No template matches this search or filter.</div>
      ) : view === 'grid' ? (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {/* No transform on hover below: a transformed parent would break the position:fixed card menu. */}
          {shown.map((t) => (
            <li key={t.id} className="card group flex min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-[var(--shadow-pop)]">
              <Link href={`/templates/${t.id}`} className="relative block h-52 overflow-hidden border-b border-hairline bg-ice-50" aria-label={`Edit ${t.name}`}>
                <HtmlThumb src={`/api/templates/preview?id=${encodeURIComponent(t.id)}`} name={t.name} />
                <span className="absolute inset-0 bg-gradient-to-t from-ink-900/20 via-transparent to-transparent opacity-0 transition group-hover:opacity-100" />
                <span className="absolute right-3 bottom-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-brand-700 opacity-0 shadow transition group-hover:opacity-100">Edit</span>
              </Link>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 text-[15px] font-bold text-ink-900">
                    <Link href={`/templates/${t.id}`} className="block truncate hover:text-brand-700 hover:underline" title={t.name}>
                      {t.name}
                    </Link>
                  </h3>
                  {rowMenu(t)}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Pill tone={categoryTone(t.category)}>{catOf(t)}</Pill>
                  <Pill tone={t.mode === 'blocks' ? 'green' : 'blue'}>{t.mode === 'blocks' ? 'Designed' : 'HTML'}</Pill>
                </div>
                {t.subject && <p className="mt-2 truncate text-[13px] text-ink-500" title={t.subject}>Subject: {t.subject}</p>}
                <p className="mt-auto pt-2 text-xs text-ink-400">
                  Updated {fmtDate(t.updatedAt)} · {formatBytes(t.sizeBytes)} · {t.placeholders.length} placeholder{t.placeholders.length === 1 ? '' : 's'}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <Link href={`/templates/${t.id}`} className="flex-1 rounded-xl border border-brand-600/50 px-3 py-1.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50">
                    Edit
                  </Link>
                  <button type="button" disabled={busyId === t.id} onClick={() => void openPreview(t)} className="flex-1 rounded-xl bg-ice-100 px-3 py-1.5 text-sm font-semibold text-ink-700 hover:bg-ice-200 disabled:opacity-50">
                    {busyId === t.id ? <Spinner /> : 'Preview'}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[72px_minmax(0,1.4fr)_130px_minmax(0,1fr)_110px_36px] items-center gap-4 border-b border-hairline bg-ice-50 px-4 py-2.5 text-xs font-bold tracking-wide text-ink-500 uppercase lg:grid">
            <span />
            <span>Name</span>
            <span>Category</span>
            <span>Subject</span>
            <span>Updated</span>
            <span />
          </div>
          <ul className="divide-y divide-hairline">
            {shown.map((t) => (
              <li key={t.id} className="grid grid-cols-[72px_minmax(0,1fr)_36px] items-center gap-4 px-4 py-3 hover:bg-ice-50 lg:grid-cols-[72px_minmax(0,1.4fr)_130px_minmax(0,1fr)_110px_36px]">
                <Link href={`/templates/${t.id}`} className="block h-14 w-[72px] overflow-hidden rounded-lg border border-hairline bg-ice-50" aria-label={`Edit ${t.name}`}>
                  <HtmlThumb src={`/api/templates/preview?id=${encodeURIComponent(t.id)}`} name={t.name} />
                </Link>
                <div className="min-w-0">
                  <Link href={`/templates/${t.id}`} className="block truncate text-sm font-bold text-ink-900 hover:text-brand-700 hover:underline" title={t.name}>{t.name}</Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-500 lg:hidden">
                    <Pill tone={categoryTone(t.category)}>{catOf(t)}</Pill> {fmtDate(t.updatedAt)}
                  </p>
                  <p className="hidden truncate text-xs text-ink-400 lg:block">{t.mode === 'blocks' ? 'Designed with blocks' : 'HTML'} · {formatBytes(t.sizeBytes)}</p>
                </div>
                <span className="hidden lg:block"><Pill tone={categoryTone(t.category)}>{catOf(t)}</Pill></span>
                <span className="hidden truncate text-sm text-ink-700 lg:block" title={t.subject}>{t.subject || '—'}</span>
                <span className="hidden text-sm text-ink-700 lg:block">{fmtDate(t.updatedAt)}</span>
                {rowMenu(t)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!loading && templates.length > 0 && (
        <p className="mt-4 text-xs text-ink-400">{fmtNum(shown.length)} of {fmtNum(templates.length)} templates shown</p>
      )}

      {preview && (
        <Modal
          size="xl"
          title={preview.name}
          onClose={() => setPreview(null)}
          bodyClassName="p-0 flex flex-col"
          footer={
            <div className="mr-auto inline-flex rounded-full bg-white p-0.5 ring-1 ring-hairline" role="group" aria-label="Preview width">
              {(['desktop', 'mobile'] as const).map((d) => (
                <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold capitalize ${device === d ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ice-100'}`}>{d}</button>
              ))}
            </div>
          }
        >
          <div className="flex-1 bg-ice-100 p-3">
            <iframe title={preview.name} srcDoc={preview.html} sandbox="" className={`mx-auto block h-[66vh] border border-hairline bg-white ${device === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'}`} />
          </div>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this template?"
          confirmLabel="Delete template"
          busy={busyId === deleting.id}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void confirmDelete(deleting)}
        >
          <p>
            “{deleting.name}” will be removed from the Library. This cannot be undone.
          </p>
          <p className="text-ink-500">Campaigns already saved keep their own copy of the email, so they are not affected.</p>
        </ConfirmDialog>
      )}

      {managing && <CategoryManager categories={categories} onClose={() => setManaging(false)} onChanged={async () => { await Promise.all([reloadCategories(), load()]) }} />}
      {toast.node}
    </div>
  )
}

function CreateOption({ to, icon, title, text, onClick }: { to: string; icon: string; title: string; text: string; onClick: () => void }) {
  return (
    <MenuItem to={to} onClick={onClick}>
      <span className="flex items-start gap-3 py-0.5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-leaf-100 to-ice-200 text-brand-600">
          <ZIcon d={icon} size={18} />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold text-ink-900">{title}</span>
          <span className="block text-xs text-ink-500">{text}</span>
        </span>
      </span>
    </MenuItem>
  )
}
