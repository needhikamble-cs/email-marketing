import crypto from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { ObjectId } from 'mongodb'

import { attachmentBucket, col, libraryBucket } from './db'
import {
  MAX_BATCH_BYTES,
  MAX_BATCH_FILES,
  checkUpload,
  ext,
  imageMatchesType,
  typeFor,
  type AssetKind,
  type LibraryAsset,
  type LibraryFolder,
} from './libraryRules'
import { sanitiseFilename } from './paths'
import type { CampaignAttachment } from './types'

/**
 * Library storage. File bytes live in GridFS (bucket "library") so they survive restarts and
 * redeploys; the `library_assets` collection holds the details people see and search.
 */

interface AssetDoc extends LibraryAsset {
  storedAs: string
}
interface FolderDoc extends LibraryFolder {
  nameKey: string
}

const assets = () => col<AssetDoc>('library_assets')
const folders = () => col<FolderDoc>('library_folders')

const publicDoc = (d: AssetDoc): LibraryAsset => {
  const { storedAs: _s, _id: _i, ...rest } = d as AssetDoc & { _id?: unknown }
  return rest
}

/** The address of a public image, as used inside emails. Only images are ever served publicly. */
export const publicImagePath = (a: Pick<LibraryAsset, 'id' | 'filename'>) => `/p/img/${a.id}/${encodeURIComponent(sanitiseFilename(a.filename, 'image').replace(/\s+/g, '-'))}`

export async function listAssets(kind: AssetKind) {
  const [docs, folderDocs] = await Promise.all([
    (await assets()).find({ kind }).sort({ createdAt: -1 }).toArray(),
    (await folders()).find({ kind }).sort({ name: 1 }).toArray(),
  ])
  const list = docs.map(publicDoc)
  return {
    assets: list,
    folders: folderDocs.map((f) => {
      const { nameKey: _k, _id: _i, ...rest } = f
      return rest
    }),
    totalBytes: list.reduce((s, a) => s + a.sizeBytes, 0),
  }
}

export async function getAsset(id: string): Promise<AssetDoc | null> {
  return (await assets()).findOne({ id })
}

export interface UploadResult {
  saved: LibraryAsset[]
  rejected: { name: string; reason: string }[]
}

/** Checks every file first, saves the good ones, and reports the rest by name. */
export async function uploadAssets(kind: AssetKind, files: File[], folderId: string | null, actorId?: string): Promise<UploadResult> {
  if (files.length === 0) throw new Error('No files were uploaded.')
  if (files.length > MAX_BATCH_FILES) throw new Error(`Upload up to ${MAX_BATCH_FILES} files at a time.`)
  if (files.reduce((s, f) => s + f.size, 0) > MAX_BATCH_BYTES) throw new Error('That upload is more than 25 MB in total. Upload fewer files at once.')

  if (folderId) {
    const folder = await (await folders()).findOne({ id: folderId, kind })
    if (!folder) throw new Error('That folder no longer exists.')
  }

  const bucket = await libraryBucket()
  const saved: LibraryAsset[] = []
  const rejected: UploadResult['rejected'] = []

  for (const file of files) {
    const problem = checkUpload(kind, file.name, file.size)
    if (problem) {
      rejected.push({ name: file.name, reason: problem })
      continue
    }
    const contentType = typeFor(kind, file.name)!
    const bytes = Buffer.from(await file.arrayBuffer())
    if (contentType.startsWith('image/') && !imageMatchesType(bytes, contentType)) {
      rejected.push({ name: file.name, reason: `"${file.name}" is not really a ${ext(file.name).toUpperCase()} image. The file content does not match its name.` })
      continue
    }
    const filename = sanitiseFilename(file.name, kind === 'image' ? 'image' : 'file')
    const upload = bucket.openUploadStream(filename, { metadata: { contentType } })
    await pipeline(Readable.from(bytes), upload)

    const now = new Date().toISOString()
    const doc: AssetDoc = {
      id: crypto.randomUUID(),
      kind,
      name: filename.replace(/\.[A-Za-z0-9]+$/, '') || filename,
      filename,
      contentType,
      sizeBytes: bytes.length,
      folderId,
      createdAt: now,
      updatedAt: now,
      createdBy: actorId,
      storedAs: upload.id.toHexString(),
    }
    await (await assets()).insertOne(doc)
    saved.push(publicDoc(doc))
  }
  return { saved, rejected }
}

export async function updateAsset(id: string, patch: { name?: string; folderId?: string | null }): Promise<LibraryAsset> {
  const coll = await assets()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That file no longer exists. It may have been deleted.')
  const $set: Partial<AssetDoc> = { updatedAt: new Date().toISOString() }
  if (patch.name !== undefined) {
    const name = patch.name.trim().slice(0, 120)
    if (!name) throw new Error('Give it a name.')
    $set.name = name
  }
  if (patch.folderId !== undefined) {
    if (patch.folderId !== null && !(await (await folders()).findOne({ id: patch.folderId, kind: existing.kind }))) {
      throw new Error('That folder no longer exists.')
    }
    $set.folderId = patch.folderId
  }
  await coll.updateOne({ id }, { $set })
  return publicDoc({ ...existing, ...$set })
}

/** Templates whose HTML points at this image. Used to warn before deleting. */
export async function imageUsage(id: string): Promise<{ id: string; name: string }[]> {
  const docs = await (await col<{ id: string; name: string; html?: string }>('templates'))
    .find({ html: { $regex: `/p/img/${id}` } }, { projection: { id: 1, name: 1 } })
    .toArray()
  return docs.map((d) => ({ id: d.id, name: d.name ?? 'Untitled' }))
}

export async function deleteAsset(id: string): Promise<boolean> {
  const coll = await assets()
  const doc = await coll.findOne({ id })
  if (!doc) return false
  try {
    await (await libraryBucket()).delete(new ObjectId(doc.storedAs))
  } catch (err) {
    if (!/FileNotFound/i.test(String((err as Error)?.name + (err as Error)?.message))) throw err
  }
  await coll.deleteOne({ id })
  return true
}

/** Streams the stored bytes. The caller sets the headers. */
export async function openAssetStream(doc: AssetDoc) {
  return (await libraryBucket()).openDownloadStream(new ObjectId(doc.storedAs))
}

/**
 * Copies a Library file into the campaign attachment bucket. The campaign gets its own copy,
 * so removing it from the campaign (which deletes that copy) can never delete the Library file.
 */
export async function copyToCampaignAttachment(id: string): Promise<CampaignAttachment> {
  const doc = await getAsset(id)
  if (!doc) throw new Error('That file no longer exists in the Library.')
  const target = (await attachmentBucket()).openUploadStream(doc.filename, { metadata: { contentType: doc.contentType } })
  await pipeline(await openAssetStream(doc), target)
  return { filename: doc.filename, storedAs: target.id.toHexString(), sizeBytes: doc.sizeBytes, contentType: doc.contentType }
}

// ---- folders -------------------------------------------------------------------------------

const keyOf = (name: string) => name.trim().toLowerCase()

export async function createFolder(kind: AssetKind, rawName: string): Promise<LibraryFolder> {
  const name = rawName.trim().slice(0, 60)
  if (!name) throw new Error('Give the folder a name.')
  if (await (await folders()).findOne({ kind, nameKey: keyOf(name) })) throw new Error(`A folder called "${name}" already exists.`)
  const doc: FolderDoc = { id: crypto.randomUUID(), kind, name, nameKey: keyOf(name), createdAt: new Date().toISOString() }
  await (await folders()).insertOne(doc)
  const { nameKey: _k, _id: _i, ...rest } = doc as FolderDoc & { _id?: unknown }
  return rest
}

export async function renameFolder(id: string, rawName: string): Promise<void> {
  const name = rawName.trim().slice(0, 60)
  if (!name) throw new Error('Give the folder a name.')
  const coll = await folders()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That folder no longer exists.')
  const clash = await coll.findOne({ kind: existing.kind, nameKey: keyOf(name), id: { $ne: id } })
  if (clash) throw new Error(`A folder called "${name}" already exists.`)
  await coll.updateOne({ id }, { $set: { name, nameKey: keyOf(name) } })
}

/** Deleting a folder never deletes the files in it: they move back to "All files". */
export async function deleteFolder(id: string): Promise<number> {
  const coll = await folders()
  const existing = await coll.findOne({ id })
  if (!existing) throw new Error('That folder no longer exists.')
  const moved = await (await assets()).updateMany({ folderId: id }, { $set: { folderId: null, updatedAt: new Date().toISOString() } })
  await coll.deleteOne({ id })
  return moved.modifiedCount
}
