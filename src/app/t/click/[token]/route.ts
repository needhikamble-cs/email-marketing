import { recordClick } from '@/lib/messages'
import { decodeUrl, verifyUrl } from '@/lib/trackingSign'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Click tracking redirect. PUBLIC: no login.
 * The destination is part of the link AND signed, so this endpoint cannot be
 * used to bounce visitors to an arbitrary site. A bad signature is refused.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const q = new URL(request.url).searchParams
  const encoded = q.get('u') ?? ''
  const sig = q.get('s') ?? ''

  let url = ''
  try {
    url = decodeUrl(encoded)
  } catch {
    // fall through to the refusal below
  }

  let valid = false
  try {
    valid = /^https?:\/\//i.test(url) && verifyUrl(token, url, sig)
  } catch {
    valid = false
  }
  if (!valid) {
    return new Response('This link is not valid.', { status: 400, headers: { 'Content-Type': 'text/plain' } })
  }

  try {
    await recordClick(token, url, request.headers.get('user-agent') ?? undefined)
  } catch {
    // Never stop a client reaching their link because logging failed.
  }
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } })
}
