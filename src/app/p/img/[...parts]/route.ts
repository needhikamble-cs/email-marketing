import { Readable } from 'node:stream'

import { getAsset, openAssetStream } from '@/lib/library'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ID = /^[0-9a-f-]{36}$/

/**
 * PUBLIC image address used inside emails: /p/img/<id>/<name>. No sign-in, because recipients'
 * mail apps cannot sign in. Only images are served here (never attachments), the id is a random
 * UUID, and the response is locked down: fixed image type, no sniffing, no scripts.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ parts: string[] }> }) {
  const { parts } = await params
  const id = parts?.[0] ?? ''
  if (!ID.test(id)) return new Response('Not found', { status: 404 })
  const doc = await getAsset(id)
  if (!doc || doc.kind !== 'image' || !doc.contentType.startsWith('image/')) return new Response('Not found', { status: 404 })
  const stream = Readable.toWeb(await openAssetStream(doc)) as ReadableStream
  return new Response(stream, {
    headers: {
      'Content-Type': doc.contentType,
      'Content-Length': String(doc.sizeBytes),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
