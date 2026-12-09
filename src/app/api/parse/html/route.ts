import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { extractPlaceholders } from '@/lib/placeholders'
import { runPreflight } from '@/lib/preflight'

export const runtime = 'nodejs'

const MAX_HTML_BYTES = 5 * 1024 * 1024

/**
 * Accepts either an uploaded file (multipart) or raw HTML (JSON), and returns
 * the placeholders it found plus the preflight warnings.
 */
export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') ?? ''
    let html: string
    let filename = 'pasted.html'

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData()
      const file = form.get('file')
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'No file was uploaded.' }, { status: 400 })
      }
      if (file.size > MAX_HTML_BYTES) {
        return NextResponse.json(
          { error: 'That HTML file is larger than 5 MB. Check you selected the right file.' },
          { status: 400 },
        )
      }
      if (!/\.html?$/i.test(file.name)) {
        return NextResponse.json(
          { error: `"${file.name}" is not an HTML file. Upload a .html file.` },
          { status: 400 },
        )
      }
      filename = file.name
      html = new TextDecoder('utf-8').decode(await file.arrayBuffer())
    } else {
      const body = (await request.json()) as { html?: string }
      html = body.html ?? ''
    }

    return NextResponse.json({
      filename,
      html,
      sizeBytes: Buffer.byteLength(html, 'utf8'),
      placeholders: extractPlaceholders(html),
      issues: runPreflight({ html }),
    })
  } catch (err) {
    return errorResponse(err)
  }
}
