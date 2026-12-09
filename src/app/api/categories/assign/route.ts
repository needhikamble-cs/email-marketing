import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { bulkAssignCategories } from '@/lib/categories'

export const runtime = 'nodejs'

/** Add and/or remove categories on several contacts of one list (or the whole list). */
export async function POST(request: Request) {
  try {
    const input = z
      .object({
        listId: z.string().min(1),
        contactIds: z.array(z.string()).max(20_000).optional(),
        add: z.array(z.string()).default([]),
        remove: z.array(z.string()).default([]),
      })
      .parse(await request.json())
    const matched = await bulkAssignCategories(input)
    return NextResponse.json({ ok: true, matched })
  } catch (err) {
    return err instanceof z.ZodError
      ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
      : errorResponse(err)
  }
}
