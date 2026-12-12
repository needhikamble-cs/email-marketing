import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { col } from '@/lib/db'
import { requireAdmin, requireUser } from '@/lib/session'
import { getUser } from '@/lib/users'

export const runtime = 'nodejs'

// Not exported: a Next.js route file may only export request handlers and route config,
// and "next build" rejects anything else (dev mode does not check this).
const FEEDBACK_KINDS = ['suggestion', 'problem', 'question', 'other'] as const

interface FeedbackDoc {
  id: string
  userId: string
  userEmail: string
  kind: (typeof FEEDBACK_KINDS)[number]
  message: string
  /** The page the person was on, so the team can see what they were looking at. */
  page: string
  createdAt: string
}

const bodySchema = z.object({
  kind: z.enum(FEEDBACK_KINDS).default('suggestion'),
  message: z.string().trim().min(5, 'Please write at least a few words.').max(2000, 'Please keep it under 2000 characters.'),
  page: z.string().max(300).default(''),
})

/** Anyone signed in can send feedback. It is saved with their name and the page they were on. */
export async function POST(request: Request) {
  try {
    const actor = await requireUser()
    if (actor instanceof NextResponse) return actor
    const input = bodySchema.parse(await request.json())
    const user = actor.id === 'dev-bypass' ? null : await getUser(actor.id)
    const doc: FeedbackDoc = {
      id: crypto.randomUUID(),
      userId: actor.id,
      userEmail: user?.email ?? '',
      kind: input.kind,
      message: input.message,
      page: input.page,
      createdAt: new Date().toISOString(),
    }
    await (await col<FeedbackDoc>('feedback')).insertOne(doc)
    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    return errorResponse(err)
  }
}

/** Only an administrator can read what was sent. */
export async function GET() {
  try {
    const actor = await requireAdmin()
    if (actor instanceof NextResponse) return actor
    const items = await (await col<FeedbackDoc>('feedback')).find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(500).toArray()
    return NextResponse.json({ items })
  } catch (err) {
    return errorResponse(err)
  }
}
