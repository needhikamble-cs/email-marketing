'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Menu, MenuHeading, MenuItem } from '@/components/lists/Menu'
import { Alert, Pill, Spinner, PageTitle, buttonClass, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import { fmtDate, fmtNum } from '@/lib/format'
import {
  FILE_ACCEPT,
  FILE_HELP,
  IMAGE_ACCEPT,
  IMAGE_HELP,
  MAX_BATCH_FILES,
  checkUpload,
  ext,
  formatSize,
  type AssetKind,
  type LibraryAsset,
  type LibraryFolder,
} from '@/lib/libraryRules'

import { ConfirmDialog, EmptyState, Modal, PromptDialog, SearchBox, ViewToggle, copyText, useToast, useViewMode } from './kit'

/**
 * One screen for both Images and Attachments: they differ only in what they accept and what a
 * person can do with an item (images give a public link for emails; files can be downloaded).
 */

const SORTS = [
  { id: 'new', label: 'Newest first' },
  { id: 'old', label: 'Oldest first' },
  { id: 'name', label: 'Name A to Z' },
  { id: 'nameDesc', label: 'Name Z to A' },
  { id: 'size', label: 'Largest first' },
] as const
type SortId = (typeof SORTS)[number]['id']

interface ListData {
  assets: LibraryAsset[]
  folders: LibraryFolder[]
  totalBytes: number
  publicBaseUrl: string
  baseUrlProblem: '' | 'missing' | 'local' | 'insecure'
}

interface Detail {
  asset: LibraryAsset
  usage: { id: string; name: string }[]
  publicPath: string | null
  publicUrl: string | null
}

const fileUrl = (id: string, download = false) => `/api/library/assets/${id}/file${download ? '?download=1' : ''}`

const EXT_TONE: Record<string, string> = {
  pdf: 'bg-red-100 text-red-800',
  doc: 'bg-ice-200 text-teal-600',
  docx: 'bg-ice-200 text-teal-600',
  xls: 'bg-leaf-100 text-leaf-700',
  xlsx: 'bg-leaf-100 text-leaf-700',
  csv: 'bg-leaf-100 text-leaf-700',
  ppt: 'bg-amber-100 text-amber-800',
  pptx: 'bg-amber-100 text-amber-800',
  zip: 'bg-violet-100 text-violet-800',
}

function FileBadge({ filename, big = false }: { filename: string; big?: boolean }) {
  const e = ext(filename)
  return (
    <span className={`flex items-center justify-center rounded-xl font-extrabold tracking-wide uppercase ${big ? 'h-20 w-20 text-lg' : 'h-10 w-10 text-[11px]'} ${EXT_TONE[e] ?? 'bg-hairline text-ink-700'}`}>{e || 'file'}</span>
  )
}

function Thumb({ a, className = '' }: { a: LibraryAsset; className?: string }) {
  if (a.kind === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={fileUrl(a.id)} alt={a.name} loading="lazy" className={`object-cover ${className}`} />
  }
  return <FileBadge filename={a.filename} big />
}

export function AssetLibrary({ kind }: { kind: AssetKind }) {
  const isImage = kind === 'image'
  const noun = isImage ? 'image' : 'file'
  const [data, setData] = useState<ListData | null>(null)
  const compactDrop = (data?.assets.length ?? 0) > 0
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortId>('new')
  const [folder, setFolder] = useState<string>('all')
  const [view, setView] = useViewMode(`library-${kind}`)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [uploading, setUploading] = useState(false)
  const [uploadErrors, setUploadErrors] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const fileInput = useRef<HTMLInputElement>(null)

  type Dialog =
    | { type: 'preview'; id: string }
    | { type: 'rename'; asset: LibraryAsset }
    | { type: 'move'; ids: string[] }
    | { type: 'delete'; ids: string[]; usage: { id: string; name: string }[] }
    | { type: 'newFolder' }
    | { type: 'renameFolder'; folder: LibraryFolder }
    | { type: 'deleteFolder'; folder: LibraryFolder }
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [dialogError, setDialogError] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/library/assets?kind=${kind}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Could not load the library.')
      setData(json)
      setLoadError('')
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load the library.')
    }
  }, [kind])

  useEffect(() => {
    void load()
  }, [load])

  const api = useCallback(async (url: string, init?: RequestInit) => {
    const res = await fetch(url, init)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error ?? 'Something went wrong. Try again.')
    return json
  }, [])
  const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  // ---- derived list ------------------------------------------------------------------------
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: data?.assets.length ?? 0 }
    for (const a of data?.assets ?? []) if (a.folderId) m[a.folderId] = (m[a.folderId] ?? 0) + 1
    return m
  }, [data])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (data?.assets ?? []).filter((a) => (folder === 'all' || a.folderId === folder) && (!q || a.name.toLowerCase().includes(q) || a.filename.toLowerCase().includes(q)))
    const by: Record<SortId, (a: LibraryAsset, b: LibraryAsset) => number> = {
      new: (a, b) => b.createdAt.localeCompare(a.createdAt),
      old: (a, b) => a.createdAt.localeCompare(b.createdAt),
      name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }),
      nameDesc: (a, b) => b.name.localeCompare(a.name, undefined, { sensitivity: 'base', numeric: true }),
      size: (a, b) => b.sizeBytes - a.sizeBytes,
    }
    return [...list].sort(by[sort])
  }, [data, query, folder, sort])

  const folderName = (id: string | null) => data?.folders.find((f) => f.id === id)?.name ?? ''
  const activeFolder = data?.folders.find((f) => f.id === folder)

  // Drop selections that no longer exist (after a delete or a folder change).
  useEffect(() => {
    if (selected.size === 0) return
    const alive = new Set(shown.map((a) => a.id))
    const next = new Set([...selected].filter((id) => alive.has(id)))
    if (next.size !== selected.size) setSelected(next)
  }, [shown, selected])

  // ---- actions -----------------------------------------------------------------------------
  async function upload(list: FileList | File[]) {
    const files = Array.from(list)
    if (files.length === 0) return
    setUploadErrors([])
    if (files.length > MAX_BATCH_FILES) {
      setUploadErrors([`Choose up to ${MAX_BATCH_FILES} files at a time.`])
      return
    }
    const problems = files.map((f) => checkUpload(kind, f.name, f.size)).filter((p): p is string => !!p)
    const good = files.filter((f) => !checkUpload(kind, f.name, f.size))
    if (good.length === 0) {
      setUploadErrors(problems)
      return
    }
    setUploading(true)
    try {
      const body = new FormData()
      body.append('kind', kind)
      if (folder !== 'all') body.append('folderId', folder)
      good.forEach((f) => body.append('files', f))
      const res = await fetch('/api/library/assets', { method: 'POST', body })
      const json = await res.json().catch(() => ({}))
      const serverRejects: string[] = (json.rejected ?? []).map((r: { reason: string }) => r.reason)
      // Refresh the list first, so the message never appears before the new items do.
      await load()
      if (!res.ok) {
        setUploadErrors([...problems, ...(serverRejects.length ? serverRejects : [json.error ?? 'Upload failed.'])])
      } else {
        setUploadErrors([...problems, ...serverRejects])
        toast.show(`${json.saved.length} ${noun}${json.saved.length === 1 ? '' : 's'} uploaded.`)
      }
    } catch (err) {
      setUploadErrors([err instanceof Error ? err.message : 'Upload failed.'])
    } finally {
      setUploading(false)
    }
  }

  async function openDelete(ids: string[]) {
    setDialogError('')
    let usage: { id: string; name: string }[] = []
    if (isImage) {
      try {
        const all = await Promise.all(ids.map((id) => api(`/api/library/assets/${id}`)))
        const seen = new Map<string, string>()
        for (const d of all) for (const u of d.usage as { id: string; name: string }[]) seen.set(u.id, u.name)
        usage = [...seen].map(([id, name]) => ({ id, name }))
      } catch {
        /* the warning is a courtesy; the delete itself still asks */
      }
    }
    setDialog({ type: 'delete', ids, usage })
  }

  async function confirmDelete(ids: string[]) {
    setBusy(true)
    setDialogError('')
    try {
      const results = await Promise.allSettled(ids.map((id) => api(`/api/library/assets/${id}`, { method: 'DELETE' })))
      const failed = results.filter((r) => r.status === 'rejected').length
      await load()
      setSelected(new Set())
      setDialog(null)
      if (failed) toast.show(`${failed} could not be deleted.`, 'bad')
      else toast.show(`${ids.length} ${noun}${ids.length === 1 ? '' : 's'} deleted.`)
    } finally {
      setBusy(false)
    }
  }

  async function moveTo(ids: string[], folderId: string | null) {
    setBusy(true)
    try {
      await Promise.all(ids.map((id) => api(`/api/library/assets/${id}`, jsonInit('PATCH', { folderId }))))
      await load()
      setSelected(new Set())
      setDialog(null)
      toast.show(folderId ? `Moved to “${folderName(folderId)}”.` : 'Moved out of its folder.')
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not move.', 'bad')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink(a: LibraryAsset) {
    try {
      const d: Detail = await api(`/api/library/assets/${a.id}`)
      if (!d.publicUrl) {
        toast.show('Set PUBLIC_BASE_URL first. The link needs your public https address.', 'bad')
        return
      }
      toast.show((await copyText(d.publicUrl)) ? 'Image link copied.' : 'Could not copy. Select the link in the preview instead.', 'ok')
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not copy the link.', 'bad')
    }
  }

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const allShownSelected = shown.length > 0 && shown.every((a) => selected.has(a.id))

  // ---- pieces ------------------------------------------------------------------------------
  const itemMenu = (a: LibraryAsset) => (
    <Menu
      fixed
      align="right"
      ariaLabel={`More actions for ${a.name}`}
      menuClassName="w-52 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
      className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100"
      label={<ZIcon d={ZP.dots} size={20} strokeWidth={2.6} />}
    >
      {(close) => (
        <>
          <MenuItem onClick={() => { close(); setDialog({ type: 'preview', id: a.id }) }}>Preview</MenuItem>
          <MenuItem onClick={() => { close(); setDialogError(''); setDialog({ type: 'rename', asset: a }) }}>Rename</MenuItem>
          <MenuItem onClick={() => { close(); setDialog({ type: 'move', ids: [a.id] }) }}>Move to folder…</MenuItem>
          {isImage && <MenuItem onClick={() => { close(); void copyLink(a) }}>Copy image link</MenuItem>}
          <MenuItem href={fileUrl(a.id, true)} onClick={close}>Download</MenuItem>
          <div className="my-1 border-t border-hairline" />
          <MenuItem danger onClick={() => { close(); void openDelete([a.id]) }}>Delete</MenuItem>
        </>
      )}
    </Menu>
  )

  const check = (a: LibraryAsset, className = '') => (
    <input
      type="checkbox"
      aria-label={`Select ${a.name}`}
      checked={selected.has(a.id)}
      onChange={() => toggle(a.id)}
      className={`h-4 w-4 cursor-pointer accent-[#0d6e4a] ${className}`}
    />
  )

  const title = isImage ? 'Images' : 'Attachments'
  const accept = isImage ? IMAGE_ACCEPT : FILE_ACCEPT
  const help = isImage ? IMAGE_HELP : FILE_HELP

  return (
    <div>
      <PageTitle
        title={title}
        subtitle={isImage ? 'Upload pictures once, then reuse them in any email template or campaign.' : 'Keep the files you send with campaigns, such as brochures, price lists and certificates.'}
        actions={
          <>
            <button type="button" className={buttonClass('secondary')} onClick={() => { setDialogError(''); setDialog({ type: 'newFolder' }) }}>
              <ZIcon d={ZP.folder} size={16} /> New folder
            </button>
            <button type="button" className={buttonClass('primary')} disabled={uploading} onClick={() => fileInput.current?.click()}>
              {uploading ? <Spinner /> : <ZIcon d={ZP.upload} size={16} strokeWidth={2.2} />} Upload {isImage ? 'images' : 'files'}
            </button>
          </>
        }
      />
      <input ref={fileInput} type="file" multiple accept={accept} className="hidden" aria-label={`Choose ${noun}s to upload`} onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = '' }} />

      {isImage && data && data.baseUrlProblem && (
        <div className="mb-4">
          <Alert tone="warn" title="Images will not load for recipients yet">
            {data.baseUrlProblem === 'missing' ? 'PUBLIC_BASE_URL is not set.' : data.baseUrlProblem === 'local' ? 'PUBLIC_BASE_URL points at this computer.' : 'PUBLIC_BASE_URL is plain http.'} Images are stored safely here, but emails link to them through your public https address. Set it before sending a campaign that uses library images.
          </Alert>
        </div>
      )}

      {loadError && (
        <div className="mb-4">
          <Alert tone="error">{loadError}</Alert>
        </div>
      )}

      {/* drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files) }}
        className={`mb-5 flex items-center justify-center rounded-2xl border-2 border-dashed px-4 text-center transition-colors ${compactDrop ? 'flex-wrap gap-x-3 gap-y-0.5 py-3' : 'flex-col gap-1 py-6'} ${dragging ? 'border-brand-600 bg-brand-50' : 'border-brand-200 bg-ice-50'}`}
      >
        <span className={`flex items-center justify-center rounded-full bg-white text-brand-600 shadow-sm ${compactDrop ? 'h-8 w-8' : 'h-11 w-11'}`}>
          {uploading ? <Spinner /> : <ZIcon d={ZP.upload} size={20} />}
        </span>
        <p className="text-sm font-semibold text-ink-900">
          {uploading ? 'Uploading…' : <>Drag {isImage ? 'images' : 'files'} here, or <button type="button" className="text-brand-700 underline" onClick={() => fileInput.current?.click()}>browse</button></>}
        </p>
        <p className="text-xs text-ink-500">{help} Up to {MAX_BATCH_FILES} at a time.{folder !== 'all' && activeFolder ? ` They will go into “${activeFolder.name}”.` : ''}</p>
      </div>

      {uploadErrors.length > 0 && (
        <div className="mb-4">
          <Alert tone="error" title="Some files were not uploaded">
            <ul className="list-disc pl-5">
              {uploadErrors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </Alert>
        </div>
      )}

      {/* folders + controls */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Folders">
          <FolderChip active={folder === 'all'} onClick={() => setFolder('all')} label="All" count={counts.all} />
          {(data?.folders ?? []).map((f) => (
            <FolderChip key={f.id} active={folder === f.id} onClick={() => setFolder(f.id)} label={f.name} count={counts[f.id] ?? 0} icon />
          ))}
          {activeFolder && (
            <Menu
              align="left"
              ariaLabel={`Folder actions for ${activeFolder.name}`}
              menuClassName="w-44 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
              className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ice-100"
              label={<ZIcon d={ZP.gear} size={16} />}
            >
              {(close) => (
                <>
                  <MenuHeading>{activeFolder.name}</MenuHeading>
                  <MenuItem onClick={() => { close(); setDialogError(''); setDialog({ type: 'renameFolder', folder: activeFolder }) }}>Rename folder</MenuItem>
                  <MenuItem danger onClick={() => { close(); setDialog({ type: 'deleteFolder', folder: activeFolder }) }}>Delete folder</MenuItem>
                </>
              )}
            </Menu>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={query} onChange={setQuery} placeholder={`Search ${isImage ? 'images' : 'files'}…`} label={`Search ${title.toLowerCase()}`} />
          <select className={`${inputClass} !w-auto`} value={sort} onChange={(e) => setSort(e.target.value as SortId)} aria-label={`Sort ${title.toLowerCase()}`}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <ViewToggle value={view} onChange={setView} />
        </div>
      </div>

      {/* selection bar */}
      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-gradient-to-r from-brand-700 to-teal-600 px-4 py-2.5 text-sm text-white" role="region" aria-label="Selected items">
          <span className="font-semibold">{selected.size} selected</span>
          <button type="button" className="rounded-full bg-white/15 px-3 py-1 font-semibold hover:bg-white/25" onClick={() => setDialog({ type: 'move', ids: [...selected] })}>Move to folder</button>
          <button type="button" className="rounded-full bg-red-600 px-3 py-1 font-semibold hover:bg-red-700" onClick={() => void openDelete([...selected])}>Delete</button>
          <button type="button" className="ml-auto text-white/80 underline hover:text-white" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      {/* content */}
      {!data && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-ink-500"><Spinner /> Loading…</p>
      ) : data && data.assets.length === 0 ? (
        <EmptyState icon={isImage ? ZP.library : ZP.paperclip} title={`No ${isImage ? 'images' : 'files'} yet`} action={<button type="button" className={buttonClass('primary')} onClick={() => fileInput.current?.click()}><ZIcon d={ZP.upload} size={16} /> Upload {isImage ? 'images' : 'files'}</button>}>
          {isImage ? 'Upload a logo, a banner or a photo and it will be ready to use in every template.' : 'Upload a brochure or a certificate and attach it to any campaign in one click.'}
        </EmptyState>
      ) : shown.length === 0 ? (
        <div className="card px-6 py-10 text-center text-sm text-ink-500">Nothing matches this search{folder !== 'all' ? ' in this folder' : ''}.</div>
      ) : view === 'grid' ? (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {shown.map((a) => (
            <li key={a.id} className={`card group flex min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-[var(--shadow-pop)] ${selected.has(a.id) ? 'ring-2 ring-brand-600' : ''}`}>
              <div className="relative">
                <button type="button" onClick={() => setDialog({ type: 'preview', id: a.id })} aria-label={`Preview ${a.name}`} className={`flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-hairline ${isImage ? 'bg-[repeating-conic-gradient(#f1f7f6_0%_25%,#fff_0%_50%)] bg-[length:16px_16px]' : 'bg-ice-100'}`}>
                  <Thumb a={a} className="h-full w-full" />
                </button>
                <span className="absolute top-2 left-2 rounded-md bg-white/90 p-1 shadow-sm">{check(a)}</span>
              </div>
              <div className="flex items-start gap-1 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-bold text-ink-900" title={a.name}>{a.name}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-500">
                    {ext(a.filename).toUpperCase()} · {formatSize(a.sizeBytes)} · {fmtDate(a.createdAt)}
                  </p>
                  {a.folderId && <p className="mt-1.5"><Pill tone="blue">{folderName(a.folderId) || 'Folder'}</Pill></p>}
                </div>
                {itemMenu(a)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[28px_minmax(0,1fr)_110px_90px_120px_36px] items-center gap-3 border-b border-hairline bg-ice-50 px-4 py-2.5 text-xs font-bold tracking-wide text-ink-500 uppercase md:grid">
            <input type="checkbox" aria-label="Select all shown" checked={allShownSelected} onChange={() => setSelected(allShownSelected ? new Set() : new Set(shown.map((a) => a.id)))} className="h-4 w-4 cursor-pointer accent-[#0d6e4a]" />
            <span>Name</span>
            <span>Folder</span>
            <span>Size</span>
            <span>Added</span>
            <span />
          </div>
          <ul className="divide-y divide-hairline">
            {shown.map((a) => (
              <li key={a.id} className={`grid grid-cols-[28px_minmax(0,1fr)_36px] items-center gap-3 px-4 py-2.5 md:grid-cols-[28px_minmax(0,1fr)_110px_90px_120px_36px] ${selected.has(a.id) ? 'bg-brand-50' : 'hover:bg-ice-50'}`}>
                {check(a)}
                <button type="button" onClick={() => setDialog({ type: 'preview', id: a.id })} className="flex min-w-0 items-center gap-3 text-left" aria-label={`Preview ${a.name}`}>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-hairline bg-ice-50">
                    {isImage ? <Thumb a={a} className="h-full w-full" /> : <FileBadge filename={a.filename} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink-900" title={a.name}>{a.name}</span>
                    <span className="block truncate text-xs text-ink-500 md:hidden">{ext(a.filename).toUpperCase()} · {formatSize(a.sizeBytes)} · {fmtDate(a.createdAt)}</span>
                    <span className="hidden truncate text-xs text-ink-400 md:block">{a.filename}</span>
                  </span>
                </button>
                <span className="hidden truncate text-sm text-ink-700 md:block">{folderName(a.folderId) || '—'}</span>
                <span className="hidden text-sm text-ink-700 md:block">{formatSize(a.sizeBytes)}</span>
                <span className="hidden text-sm text-ink-700 md:block">{fmtDate(a.createdAt)}</span>
                {itemMenu(a)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && data.assets.length > 0 && (
        <p className="mt-4 text-xs text-ink-400">
          {fmtNum(shown.length)} of {fmtNum(data.assets.length)} {isImage ? 'images' : 'files'} shown · {formatSize(data.totalBytes)} stored
        </p>
      )}

      {/* dialogs */}
      {dialog?.type === 'preview' && <PreviewDialog id={dialog.id} kind={kind} onClose={() => setDialog(null)} onRename={(a) => { setDialogError(''); setDialog({ type: 'rename', asset: a }) }} onDelete={(a) => void openDelete([a.id])} onCopy={(m, t) => toast.show(m, t)} />}

      {dialog?.type === 'rename' && (
        <PromptDialog
          title={`Rename ${noun}`}
          label="Name"
          initial={dialog.asset.name}
          maxLength={120}
          busy={busy}
          error={dialogError}
          confirmLabel="Rename"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            setBusy(true)
            setDialogError('')
            try {
              await api(`/api/library/assets/${dialog.asset.id}`, jsonInit('PATCH', { name }))
              await load()
              setDialog(null)
              toast.show('Renamed.')
            } catch (err) {
              setDialogError(err instanceof Error ? err.message : 'Could not rename.')
            } finally {
              setBusy(false)
            }
          }}
        />
      )}

      {dialog?.type === 'move' && (
        <Modal
          size="sm"
          title="Move to folder"
          onClose={() => setDialog(null)}
          footer={<button type="button" className={buttonClass('secondary')} onClick={() => setDialog(null)}>Cancel</button>}
        >
          <p className="mb-3 text-sm text-ink-500">Choose where {dialog.ids.length === 1 ? 'this item' : `these ${dialog.ids.length} items`} should go.</p>
          <ul className="space-y-1.5">
            <li><button type="button" disabled={busy} onClick={() => void moveTo(dialog.ids, null)} className="w-full rounded-xl border border-hairline px-3 py-2 text-left text-sm font-semibold text-ink-700 hover:bg-ice-100 disabled:opacity-50">No folder</button></li>
            {(data?.folders ?? []).map((f) => (
              <li key={f.id}><button type="button" disabled={busy} onClick={() => void moveTo(dialog.ids, f.id)} className="flex w-full items-center gap-2 rounded-xl border border-hairline px-3 py-2 text-left text-sm font-semibold text-ink-700 hover:bg-ice-100 disabled:opacity-50"><ZIcon d={ZP.folder} size={16} className="text-brand-600" /> {f.name}</button></li>
            ))}
          </ul>
          {(data?.folders.length ?? 0) === 0 && <p className="mt-3 text-sm text-ink-500">You have no folders yet. Close this and use “New folder” first.</p>}
        </Modal>
      )}

      {dialog?.type === 'delete' && (
        <ConfirmDialog
          title={`Delete ${dialog.ids.length === 1 ? `this ${noun}` : `${dialog.ids.length} ${noun}s`}?`}
          confirmLabel="Delete permanently"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() => void confirmDelete(dialog.ids)}
        >
          <p>This removes {dialog.ids.length === 1 ? 'it' : 'them'} from the Library for good. It cannot be undone.</p>
          {dialog.usage.length > 0 && (
            <Alert tone="warn" title={`Used in ${dialog.usage.length} template${dialog.usage.length === 1 ? '' : 's'}`}>
              {dialog.usage.slice(0, 5).map((u) => u.name).join(', ')}
              {dialog.usage.length > 5 ? ` and ${dialog.usage.length - 5} more` : ''}. Those emails will show a broken image, and so will emails already sent.
            </Alert>
          )}
          {!isImage && <p className="text-ink-500">Campaigns that already have a copy of the file attached keep their own copy.</p>}
        </ConfirmDialog>
      )}

      {dialog?.type === 'newFolder' && (
        <PromptDialog
          title="New folder"
          label="Folder name"
          busy={busy}
          error={dialogError}
          confirmLabel="Create folder"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            setBusy(true)
            setDialogError('')
            try {
              const json = await api('/api/library/folders', jsonInit('POST', { kind, name }))
              await load()
              setFolder(json.folder.id)
              setDialog(null)
              toast.show(`Folder “${name}” created.`)
            } catch (err) {
              setDialogError(err instanceof Error ? err.message : 'Could not create the folder.')
            } finally {
              setBusy(false)
            }
          }}
        />
      )}

      {dialog?.type === 'renameFolder' && (
        <PromptDialog
          title="Rename folder"
          label="Folder name"
          initial={dialog.folder.name}
          busy={busy}
          error={dialogError}
          confirmLabel="Rename"
          onCancel={() => setDialog(null)}
          onSubmit={async (name) => {
            setBusy(true)
            setDialogError('')
            try {
              await api('/api/library/folders', jsonInit('PATCH', { id: dialog.folder.id, name }))
              await load()
              setDialog(null)
              toast.show('Folder renamed.')
            } catch (err) {
              setDialogError(err instanceof Error ? err.message : 'Could not rename the folder.')
            } finally {
              setBusy(false)
            }
          }}
        />
      )}

      {dialog?.type === 'deleteFolder' && (
        <ConfirmDialog
          title={`Delete the folder “${dialog.folder.name}”?`}
          confirmLabel="Delete folder"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            setBusy(true)
            try {
              await api(`/api/library/folders?id=${encodeURIComponent(dialog.folder.id)}`, { method: 'DELETE' })
              setFolder('all')
              await load()
              setDialog(null)
              toast.show('Folder deleted. Its files are still in the Library.')
            } catch (err) {
              toast.show(err instanceof Error ? err.message : 'Could not delete the folder.', 'bad')
            } finally {
              setBusy(false)
            }
          }}
        >
          <p>The folder is removed. The {counts[dialog.folder.id] ?? 0} {isImage ? 'image' : 'file'}{(counts[dialog.folder.id] ?? 0) === 1 ? '' : 's'} inside stay in your Library, under “All”.</p>
        </ConfirmDialog>
      )}

      {toast.node}
    </div>
  )
}

function FolderChip({ active, onClick, label, count, icon = false }: { active: boolean; onClick: () => void; label: string; count: number; icon?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex max-w-[14rem] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${active ? 'bg-brand-700 text-white' : 'bg-white text-ink-700 ring-1 ring-hairline hover:bg-ice-100'}`}
    >
      {icon && <ZIcon d={ZP.folder} size={14} />}
      <span className="truncate">{label}</span>
      <span className={active ? 'text-white/75' : 'text-ink-400'}>{fmtNum(count)}</span>
    </button>
  )
}

function PreviewDialog({
  id,
  kind,
  onClose,
  onRename,
  onDelete,
  onCopy,
}: {
  id: string
  kind: AssetKind
  onClose: () => void
  onRename: (a: LibraryAsset) => void
  onDelete: (a: LibraryAsset) => void
  onCopy: (message: string, tone: 'ok' | 'bad') => void
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let off = false
    void fetch(`/api/library/assets/${id}`)
      .then(async (r) => {
        const j = await r.json()
        if (!r.ok) throw new Error(j.error)
        if (!off) setDetail(j)
      })
      .catch((e) => !off && setError(e instanceof Error ? e.message : 'Could not open this item.'))
    return () => {
      off = true
    }
  }, [id])

  const a = detail?.asset
  const isPdf = a?.contentType === 'application/pdf'
  const isText = a?.contentType === 'text/plain'
  return (
    <Modal
      size="lg"
      title={a?.name ?? 'Preview'}
      onClose={onClose}
      bodyClassName="p-0"
      footer={
        a && (
          <>
            <button type="button" className={buttonClass('danger')} onClick={() => onDelete(a)}>Delete</button>
            <button type="button" className={buttonClass('secondary')} onClick={() => onRename(a)}>Rename</button>
            <a className={buttonClass('primary')} href={fileUrl(a.id, true)}><ZIcon d={ZP.download} size={16} /> Download</a>
          </>
        )
      }
    >
      {error ? (
        <div className="p-5"><Alert tone="error">{error}</Alert></div>
      ) : !a ? (
        <p className="flex items-center gap-2 p-5 text-sm text-ink-500"><Spinner /> Loading…</p>
      ) : (
        <div className="grid md:grid-cols-[minmax(0,1fr)_260px]">
          <div className={`flex min-h-[260px] items-center justify-center p-3 ${kind === 'image' ? 'bg-[repeating-conic-gradient(#f1f7f6_0%_25%,#fff_0%_50%)] bg-[length:16px_16px]' : 'bg-ice-100'}`}>
            {kind === 'image' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={fileUrl(a.id)} alt={a.name} className="max-h-[60vh] max-w-full object-contain" />
            ) : isPdf || isText ? (
              <iframe title={a.name} src={fileUrl(a.id)} className="h-[60vh] w-full border-0 bg-white" />
            ) : (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <FileBadge filename={a.filename} big />
                <p className="max-w-xs text-sm text-ink-500">This file type cannot be previewed in the browser. Download it to open it.</p>
              </div>
            )}
          </div>
          <dl className="space-y-3 border-t border-hairline p-5 text-sm md:border-t-0 md:border-l">
            <Row k="File name" v={a.filename} />
            <Row k="Type" v={`${ext(a.filename).toUpperCase()} · ${a.contentType}`} />
            <Row k="Size" v={formatSize(a.sizeBytes)} />
            <Row k="Added" v={fmtDate(a.createdAt)} />
            {kind === 'image' && (
              <div>
                <dt className="text-xs font-bold tracking-wide text-ink-400 uppercase">Link for emails</dt>
                <dd className="mt-1">
                  {detail.publicUrl ? (
                    <>
                      <input readOnly aria-label="Public image link" className={`${inputClass} !py-1.5 text-xs`} value={detail.publicUrl} onFocus={(e) => e.currentTarget.select()} />
                      <button type="button" className="mt-2 text-sm font-semibold text-brand-700 hover:underline" onClick={async () => onCopy((await copyText(detail.publicUrl!)) ? 'Image link copied.' : 'Could not copy. Select the link and copy it.', 'ok')}>Copy link</button>
                    </>
                  ) : (
                    <span className="text-ink-500">Set PUBLIC_BASE_URL to get a public link.</span>
                  )}
                </dd>
              </div>
            )}
            {kind === 'image' && (
              <div>
                <dt className="text-xs font-bold tracking-wide text-ink-400 uppercase">Used in</dt>
                <dd className="mt-1 text-ink-700">{detail.usage.length === 0 ? 'No template yet' : detail.usage.map((u) => u.name).join(', ')}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </Modal>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs font-bold tracking-wide text-ink-400 uppercase">{k}</dt>
      <dd className="mt-0.5 break-words text-ink-900">{v}</dd>
    </div>
  )
}
