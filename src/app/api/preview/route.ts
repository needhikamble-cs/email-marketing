import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { mergeHtml } from '@/lib/placeholders'
import { buildMessage } from '@/lib/tracking'
import { publicBaseUrl } from '@/lib/trackingSign'

export const runtime = 'nodejs'

const schema = z.object({
  html: z.string(),
  subject: z.string(),
  values: z.record(z.string(), z.string()),
})

/** Renders one merged message exactly as it would be sent. */
export async function POST(request: Request) {
  try {
    const { html, subject, values } = schema.parse(await request.json())
    // Same builder as the real send (footer included), minus tracking.
    const built = buildMessage({
      html,
      subject,
      values,
      token: 'test-preview',
      base: publicBaseUrl() || 'https://example.invalid',
      track: false,
    })
    const unresolved = [...new Set([...mergeHtml(html, values).unresolved, ...mergeHtml(subject, values).unresolved])]

    return NextResponse.json({
      html: built.html,
      subject: built.subject,
      text: built.text,
      unresolved,
    })
  } catch (err) {
    return errorResponse(err)
  }
}
