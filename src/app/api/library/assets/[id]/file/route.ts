import { Readable } from 'node:stream'

import { getAsset, openAssetStream } from '@/lib/library'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Types a browser may show inline. Everything else is always offered as a download. */
const INLINE_OK = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain'])

/** Signed-in access to the stored file: preview (inline) or download (?download=1). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const doc = await getAsset(id)
  if (!doc) return Response.json({ error: 'That file no longer exists.' }, { status: 404 })
  const download = new URL(request.url).searchParams.get('download') === '1'
  const inline = !download && INLINE_OK.has(doc.contentType)
  const name = doc.filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')
  const stream = Readable.toWeb(await openAssetStream(doc)) as ReadableStream
  return new Response(stream, {
    headers: {
      'Content-Type': doc.contentType,
      'Content-Length': String(doc.sizeBytes),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'",
      'Cache-Control': 'private, max-age=300',
    },
  })
}
