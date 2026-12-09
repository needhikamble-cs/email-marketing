import { recordUnsubscribe } from '@/lib/messages'
import { publicBaseUrl } from '@/lib/trackingSign'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/**
 * Performs the unsubscribe. PUBLIC: no login.
 *
 * Only a POST changes anything. Mail scanners and link previewers fetch URLs with
 * GET, so a GET here just sends the visitor to the unsubscribe page, which asks
 * them to confirm. Nothing is unsubscribed by looking.
 *
 * Two kinds of POST are accepted, and nothing else:
 *  - the Confirm button on the unsubscribe page (a form that sends from=page)
 *  - the mail client's own Unsubscribe button (RFC 8058 one-click), whose body is
 *    exactly "List-Unsubscribe=One-Click". A bare POST with no such body is refused,
 *    so a scanner that merely POSTs to the header URL does not unsubscribe anyone.
 */
function pageUrl(request: Request, token: string, query = '') {
  return new URL(`/u/${token}${query}`, publicBaseUrl() || request.url)
}

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return Response.redirect(pageUrl(request, TOKEN.test(token) ? token : 'invalid'), 303)
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const form = await request.formData().catch(() => null)
  const fromPage = form?.get('from') === 'page'
  const oneClick = form?.get('List-Unsubscribe') === 'One-Click'

  if (!fromPage && !oneClick) return new Response('Not a valid unsubscribe request.', { status: 400 })
  // Links in [TEST] emails: show the page, change nothing.
  if (token === 'test-preview') {
    return fromPage
      ? Response.redirect(pageUrl(request, token, '?done=1'), 303)
      : new Response('Test link: nothing was changed.', { status: 200 })
  }
  if (!TOKEN.test(token)) {
    return fromPage ? Response.redirect(pageUrl(request, 'invalid'), 303) : new Response('Invalid link.', { status: 400 })
  }

  let outcome
  try {
    outcome = await recordUnsubscribe(token, fromPage ? 'page' : 'one-click')
  } catch {
    return new Response('Something went wrong. Please try again, or reply to the email with UNSUBSCRIBE.', {
      status: 500,
    })
  }

  if (outcome.outcome === 'invalid' || outcome.outcome === 'expired') {
    // The page shows the matching "invalid / expired" message.
    return fromPage ? Response.redirect(pageUrl(request, token), 303) : new Response('This link is not valid.', { status: 404 })
  }
  return fromPage ? Response.redirect(pageUrl(request, token, '?done=1'), 303) : new Response('Unsubscribed.', { status: 200 })
}
