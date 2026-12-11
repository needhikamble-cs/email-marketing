/**
 * What the Library accepts. Shared by the browser (to explain a refusal before uploading)
 * and the server (which checks again, because the browser is never trusted).
 */

export type AssetKind = 'image' | 'file'

export const MB = 1024 * 1024

/** Images go into emails and load from a public address, so keep them small. */
export const MAX_IMAGE_BYTES = 5 * MB
/** Same ceiling the campaign attachment upload already uses. */
export const MAX_FILE_BYTES = 10 * MB
/** One upload request. Keeps a single call from holding the server for long. */
export const MAX_BATCH_FILES = 12
export const MAX_BATCH_BYTES = 25 * MB

/** SVG is left out on purpose: it can carry script and many mail apps will not show it. */
export const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

export const IMAGE_ACCEPT = Object.keys(IMAGE_TYPES).map((e) => `.${e}`).join(',')
export const FILE_ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(',')

export const IMAGE_HELP = 'PNG, JPG, GIF or WebP, up to 5 MB each.'
export const FILE_HELP = 'PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP or an image, up to 10 MB each.'

export const ext = (filename: string) => {
  const m = /\.([A-Za-z0-9]+)$/.exec(filename.trim())
  return m ? m[1].toLowerCase() : ''
}

export const formatSize = (bytes: number) =>
  bytes >= MB ? `${(bytes / MB).toFixed(bytes >= 10 * MB ? 0 : 1).replace(/\.0$/, '')} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`

/** The mime type we will store and serve, decided from the extension (never from what the browser claims). */
export function typeFor(kind: AssetKind, filename: string): string | null {
  return (kind === 'image' ? IMAGE_TYPES : FILE_TYPES)[ext(filename)] ?? null
}

/** Returns a plain-English reason, or null when the file is fine. */
export function checkUpload(kind: AssetKind, filename: string, size: number): string | null {
  const type = typeFor(kind, filename)
  if (!type) {
    return kind === 'image'
      ? `"${filename}" is not a supported image. Use ${IMAGE_HELP.replace(', up to 5 MB each.', '.')}`
      : `"${filename}" is not a supported file type. Allowed: ${Object.keys(FILE_TYPES).join(', ')}.`
  }
  if (size <= 0) return `"${filename}" is empty.`
  const max = kind === 'image' ? MAX_IMAGE_BYTES : MAX_FILE_BYTES
  if (size > max) return `"${filename}" is ${formatSize(size)}. The limit is ${formatSize(max)} per ${kind === 'image' ? 'image' : 'file'}.`
  return null
}

/** True when the first bytes really look like the claimed image type. */
export function imageMatchesType(bytes: Uint8Array, mime: string): boolean {
  const at = (i: number) => bytes[i]
  switch (mime) {
    case 'image/png':
      return at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47
    case 'image/jpeg':
      return at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff
    case 'image/gif':
      return at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38
    case 'image/webp':
      return at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50
    default:
      return true
  }
}

export interface LibraryAsset {
  id: string
  kind: AssetKind
  /** Name shown in the Library. Can be renamed without touching the stored file. */
  name: string
  /** Original file name, used for downloads and as the extension. */
  filename: string
  contentType: string
  sizeBytes: number
  folderId: string | null
  createdAt: string
  updatedAt: string
  createdBy?: string
  /** Added by the list API for images: the public address emails use. */
  publicUrl?: string | null
}

export interface LibraryFolder {
  id: string
  kind: AssetKind
  name: string
  createdAt: string
}

export const isImageType = (contentType: string) => contentType.startsWith('image/')
