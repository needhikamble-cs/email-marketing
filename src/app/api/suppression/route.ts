import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { addSuppression, listSuppression, removeSuppression } from '@/lib/suppression'

export const runtime = 'nodejs'

const addSchema = z.object({
  /** Free text: addresses separated by newlines, commas or semicolons. */
  emails: z.string().min(1, 'Enter at least one email address.'),
  reason: z.string().trim().default(''),
})

export async function GET() {
  try {
    return NextResponse.json({ entries: await listSuppression() })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const { emails, reason } = addSchema.parse(await request.json())
    const list = emails
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean)

    const invalid = list.filter((e) => !e.includes('@'))
    if (invalid.length > 0) {
      return NextResponse.json(
        { error: `These do not look like email addresses: ${invalid.slice(0, 5).join(', ')}` },
        { status: 400 },
      )
    }

    const added = await addSuppression(list, reason)
    return NextResponse.json({
      added,
      skipped: list.length - added,
      entries: await listSuppression(),
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const email = new URL(request.url).searchParams.get('email')
    if (!email) return NextResponse.json({ error: 'Missing email.' }, { status: 400 })
    const removed = await removeSuppression(email)
    if (!removed) return NextResponse.json({ error: 'Address not on the list.' }, { status: 404 })
    return NextResponse.json({ ok: true, entries: await listSuppression() })
  } catch (err) {
    return errorResponse(err)
  }
}
