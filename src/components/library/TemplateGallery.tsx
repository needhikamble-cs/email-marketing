'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { HtmlThumb } from '@/components/library/HtmlThumb'
import { EmptyState, Modal, SearchBox } from '@/components/library/kit'
import { Alert, Pill, Spinner, PageTitle, buttonClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtNum } from '@/lib/format'
import { categoryTone } from '@/lib/templateCategories'

export interface GalleryItem {
  key: string
  name: string
  category: string
  subject: string
  blurb: string
  html: string
  /** Body to save. Blocks keep the template editable in the visual editor. */
  payload: Record<string, unknown>
}

/**
 * Shared screen for Basic and Pre-designed templates: look through ready-made designs, preview one,
 * and "Use this template" to save your own editable copy. The original here never changes.
 */
export function TemplateGallery({ title, subtitle, items, noun }: { title: string; subtitle: string; items: GalleryItem[]; noun: string }) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('all')
  const [preview, setPreview] = useState<GalleryItem | null>(null)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [using, setUsing] = useState('')
  const [error, setError] = useState('')

  const cats = useMemo(() => [...new Set(items.map((i) => i.category))], [items])
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: items.length }
    for (const i of items) m[i.category] = (m[i.category] ?? 0) + 1
    return m
  }, [items])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((i) => (cat === 'all' || i.category === cat) && (!q || i.name.toLowerCase().includes(q) || i.blurb.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)))
  }, [items, query, cat])

  async function use(item: GalleryItem) {
    setUsing(item.key)
    setError('')
    try {
      const res = await fetch('/api/templates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item.payload) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not create the template.')
      router.push(`/templates/${data.template.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the template.')
      setUsing('')
    }
  }

  return (
    <div>
      <Link href="/templates" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
        <ZIcon d={ZP.chevronRight} size={14} className="rotate-180" /> Email Templates
      </Link>
      <PageTitle title={title} subtitle={subtitle} />

      {error && (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
          {['all', ...cats].map((c) => (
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
        </div>
        <SearchBox value={query} onChange={setQuery} placeholder="Search templates…" label={`Search ${noun}`} />
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={ZP.search} title="Nothing matches">Try a different word or choose All.</EmptyState>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((i) => (
            <li key={i.key} className="card flex min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-[var(--shadow-pop)]">
              <button type="button" onClick={() => { setDevice('desktop'); setPreview(i) }} aria-label={`Preview ${i.name}`} className="relative block h-60 overflow-hidden border-b border-hairline bg-ice-50 text-left">
                <HtmlThumb html={i.html} name={i.name} />
              </button>
              <div className="flex flex-1 flex-col p-4">
                <h3 className="truncate text-[15px] font-bold text-ink-900" title={i.name}>{i.name}</h3>
                <p className="mt-1.5"><Pill tone={categoryTone(i.category)}>{i.category}</Pill></p>
                <p className="mt-2 text-[13px] text-ink-500">{i.blurb}</p>
                <div className="mt-auto flex items-center gap-2 pt-4">
                  <button type="button" onClick={() => { setDevice('desktop'); setPreview(i) }} className="flex-1 rounded-xl bg-ice-100 px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-ice-200">
                    <ZIcon d={ZP.eye} size={15} className="mr-1.5 inline -mt-0.5" />Preview
                  </button>
                  <button type="button" disabled={!!using} onClick={() => void use(i)} className={buttonClass('primary', 'flex-1')}>
                    {using === i.key ? <Spinner /> : null} Use this
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {preview && (
        <Modal
          size="xl"
          title={`${preview.name} · ${preview.category}`}
          onClose={() => setPreview(null)}
          bodyClassName="p-0 flex flex-col"
          footer={
            <>
              <div className="mr-auto inline-flex rounded-full bg-white p-0.5 ring-1 ring-hairline" role="group" aria-label="Preview width">
                {(['desktop', 'mobile'] as const).map((d) => (
                  <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold capitalize ${device === d ? 'bg-brand-700 text-white' : 'text-ink-700 hover:bg-ice-100'}`}>{d}</button>
                ))}
              </div>
              <button type="button" className={buttonClass('secondary')} onClick={() => setPreview(null)}>Close</button>
              <button type="button" disabled={!!using} className={buttonClass('primary')} onClick={() => void use(preview)}>
                {using === preview.key && <Spinner />} Use this template
              </button>
            </>
          }
        >
          <div className="flex-1 bg-ice-100 p-3">
            <iframe title={preview.name} srcDoc={preview.html} sandbox="" className={`mx-auto block h-[66vh] border border-hairline bg-white ${device === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'}`} />
          </div>
        </Modal>
      )}
    </div>
  )
}
