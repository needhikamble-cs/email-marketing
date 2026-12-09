import { recordOpen } from '@/lib/messages'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// 1x1 transparent GIF.
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

/**
 * Open tracking pixel. PUBLIC: no login. Always answers with the image, even
 * for an unknown token or a database error, so a broken record never shows a
 * broken-image box inside a client's email.
 *
 * A request is counted as an open only when it looks like a real mail client
 * (see trackingBots.ts). Scanners and crawlers are logged but not counted, and a
 * repeat within a few seconds is one open. Apple Mail Privacy Protection and some
 * corporate scanners still look like browsers, so an "open" is not proof a person
 * read the email.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const clean = token.replace(/\.gif$/i, '')
  if (/^[A-Za-z0-9_-]{16,64}$/.test(clean)) {
    try {
      await recordOpen(clean, request.headers.get('user-agent') ?? undefined)
    } catch {
      // Tracking must never break the email.
    }
  }
  return new Response(new Uint8Array(PIXEL), {
    headers: {
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Content-Length': String(PIXEL.length),
    },
  })
}
