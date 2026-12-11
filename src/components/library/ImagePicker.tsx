'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Alert, Spinner, buttonClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { IMAGE_ACCEPT, IMAGE_HELP, checkUpload, type LibraryAsset, type LibraryFolder } from '@/lib/libraryRules'

import { Modal, SearchBox } from './kit'

export interface PickedImage {
  asset: LibraryAsset
  /** The public https address to put in an email. */
  url: string
}

/** Choose a picture from the Library for an email (or upload a new one on the spot). */
export function ImagePicker({ onPick, onClose }: { onPick: (img: PickedImage) => void; onClose: () => void }) {
  const [assets, setAssets] = useState<LibraryAsset[] | null>(null)
  const [folders, setFolders] = useState<LibraryFolder[]>([])
  const [problem, setProblem] = useState<'' | 'missing' | 'local' | 'insecure'>('')
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState('all')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/library/assets?kind=image')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Could not load your images.')
      setAssets(json.assets)
      setFolders(json.folders)
      setProblem(json.baseUrlProblem)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your images.')
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (assets ?? []).filter((a) => (folder === 'all' || a.folderId === folder) && (!q || a.name.toLowerCase().includes(q)))
  }, [assets, query, folder])

  async function upload(files: FileList) {
    setError('')
    const list = Array.from(files)
    const bad = list.map((f) => checkUpload('image', f.name, f.size)).find(Boolean)
    if (bad) return setError(bad)
    setUploading(true)
    try {
      const body = new FormData()
      body.append('kind', 'image')
      list.forEach((f) => body.append('files', f))
      const res = await fetch('/api/library/assets', { method: 'POST', body })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Upload failed.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const noBase = problem === 'missing'
  return (
    <Modal
      size="lg"
      title="Choose an image from the Library"
      onClose={onClose}
      footer={
        <>
          <p className="mr-auto text-xs text-ink-500">{IMAGE_HELP}</p>
          <input ref={input} type="file" multiple accept={IMAGE_ACCEPT} className="hidden" aria-label="Upload images" onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = '' }} />
          <button type="button" className={buttonClass('secondary')} disabled={uploading} onClick={() => input.current?.click()}>
            {uploading ? <Spinner /> : <ZIcon d={ZP.upload} size={16} />} Upload new
          </button>
          <button type="button" className={buttonClass('secondary')} onClick={onClose}>Cancel</button>
        </>
      }
    >
      {error && <div className="mb-3"><Alert tone="error">{error}</Alert></div>}
      {problem && (
        <div className="mb-3">
          <Alert tone="warn" title={noBase ? 'No public address set' : 'Images will not load for recipients yet'}>
            {noBase ? 'PUBLIC_BASE_URL is not set, so a link for the image cannot be made.' : problem === 'local' ? 'PUBLIC_BASE_URL points at this computer. The link works only here.' : 'PUBLIC_BASE_URL is plain http. Use https so mail apps load the image.'}
          </Alert>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder="Search images…" label="Search images" />
        {folders.length > 0 && (
          <select className="rounded-xl border border-hairline bg-white px-3 py-2 text-sm" value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder">
            <option value="all">All folders</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        )}
      </div>
      {assets === null && !error ? (
        <p className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</p>
      ) : shown.length === 0 ? (
        <p className="rounded-xl bg-ice-50 px-4 py-10 text-center text-sm text-ink-500">{(assets ?? []).length === 0 ? 'Your image library is empty. Use “Upload new” to add one.' : 'No image matches this search.'}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {shown.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                disabled={!a.publicUrl}
                onClick={() => a.publicUrl && onPick({ asset: a, url: a.publicUrl })}
                aria-label={`Use ${a.name}`}
                className="group block w-full overflow-hidden rounded-xl border border-hairline bg-white text-left hover:border-brand-600 hover:shadow-[var(--shadow-pop)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="block aspect-[4/3] bg-[repeating-conic-gradient(#f1f7f6_0%_25%,#fff_0%_50%)] bg-[length:16px_16px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/library/assets/${a.id}/file`} alt="" loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="block truncate px-2.5 py-2 text-xs font-semibold text-ink-900">{a.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
