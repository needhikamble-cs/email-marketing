'use client'

import { useEffect, useMemo, useState } from 'react'

import { Alert, Spinner, buttonClass } from '@/components/ui'
import { ext, formatSize, type LibraryAsset } from '@/lib/libraryRules'
import type { CampaignAttachment } from '@/lib/types'

import { Modal, SearchBox } from './kit'

/**
 * Pick files from the Library to attach to a campaign. The campaign gets its own copy, so deleting
 * the file from the Library later does not break a campaign that already has it.
 */
export function FilePicker({
  already,
  remainingBytes,
  onClose,
  onAttach,
}: {
  /** Library ids already attached in this campaign, shown as taken. */
  already: string[]
  /** How much room is left under the per-campaign ceiling. */
  remainingBytes: number
  onClose: () => void
  onAttach: (files: CampaignAttachment[]) => void
}) {
  const [assets, setAssets] = useState<LibraryAsset[] | null>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let off = false
    void fetch('/api/library/assets?kind=file')
      .then(async (r) => {
        const j = await r.json()
        if (!r.ok) throw new Error(j.error ?? 'Could not load your files.')
        if (!off) setAssets(j.assets)
      })
      .catch((e) => !off && setError(e instanceof Error ? e.message : 'Could not load your files.'))
    return () => {
      off = true
    }
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (assets ?? []).filter((a) => !q || a.name.toLowerCase().includes(q) || a.filename.toLowerCase().includes(q))
  }, [assets, query])

  const pickedBytes = (assets ?? []).filter((a) => picked.has(a.id)).reduce((s, a) => s + a.sizeBytes, 0)
  const tooBig = pickedBytes > remainingBytes

  async function attach() {
    setBusy(true)
    setError('')
    try {
      const out: CampaignAttachment[] = []
      for (const id of picked) {
        const res = await fetch(`/api/library/assets/${id}/attach`, { method: 'POST' })
        const j = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(j.error ?? 'Could not attach that file.')
        out.push(j.attachment)
      }
      onAttach(out)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach the files.')
      setBusy(false)
    }
  }

  return (
    <Modal
      size="md"
      title="Attach files from the Library"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <span className={`mr-auto text-xs ${tooBig ? 'font-semibold text-red-700' : 'text-ink-500'}`}>
            {picked.size} selected · {formatSize(pickedBytes)} of {formatSize(Math.max(remainingBytes, 0))} left
          </span>
          <button type="button" className={buttonClass('secondary')} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={buttonClass('primary')} disabled={busy || picked.size === 0 || tooBig} onClick={() => void attach()}>
            {busy && <Spinner />} Attach {picked.size > 0 ? picked.size : ''}
          </button>
        </>
      }
    >
      {error && <div className="mb-3"><Alert tone="error">{error}</Alert></div>}
      {tooBig && <div className="mb-3"><Alert tone="warn">That is more than the 15 MB limit for one campaign. Untick a file or two.</Alert></div>}
      <div className="mb-3"><SearchBox value={query} onChange={setQuery} placeholder="Search files…" label="Search files" /></div>
      {assets === null && !error ? (
        <p className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</p>
      ) : shown.length === 0 ? (
        <p className="rounded-xl bg-ice-50 px-4 py-8 text-center text-sm text-ink-500">
          {(assets ?? []).length === 0 ? 'No files in the Library yet. Add some under Library, then Attachments.' : 'No file matches this search.'}
        </p>
      ) : (
        <ul className="divide-y divide-hairline rounded-xl border border-hairline">
          {shown.map((a) => {
            const taken = already.includes(a.id)
            return (
              <li key={a.id}>
                <label className={`flex items-center gap-3 px-3 py-2.5 ${taken ? 'opacity-50' : 'cursor-pointer hover:bg-ice-50'}`}>
                  <input
                    type="checkbox"
                    disabled={taken}
                    checked={picked.has(a.id)}
                    onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n })}
                    className="h-4 w-4 accent-[#0d6e4a]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-900">{a.name}</span>
                    <span className="block truncate text-xs text-ink-500">{ext(a.filename).toUpperCase()} · {formatSize(a.sizeBytes)}{taken ? ' · already attached' : ''}</span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
