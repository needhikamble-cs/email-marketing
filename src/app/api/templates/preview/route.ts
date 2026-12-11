import { errorResponse } from '@/lib/apiError'
import { templateHtml } from '@/lib/templates'

export const runtime = 'nodejs'

/**
 * A template's HTML for the gallery thumbnails. It is shown in a sandboxed iframe and the
 * policy below blocks scripts, forms and navigation, so a pasted template cannot run code here.
 */
export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return new Response('Missing template id.', { status: 400 })
    const html = await templateHtml(id)
    if (html === null) return new Response('Template not found.', { status: 404 })
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "sandbox; default-src 'none'; img-src * data:; style-src 'unsafe-inline' *; font-src *",
        'Cache-Control': 'private, max-age=30',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (err) {
    return errorResponse(err)
  }
}
