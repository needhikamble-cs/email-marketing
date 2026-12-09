import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { resolveCategoryRecipients } from '@/lib/categoryQueries'

export const runtime = 'nodejs'

/**
 * Campaign recipients picked by category. Same shape as /api/lists/rows
 * (headers, rows, auto mapping) plus the counts shown on the Recipients step.
 */
export async function POST(request: Request) {
  try {
    const { categoryIds, placeholders } = z
      .object({
        categoryIds: z.array(z.string()).min(1, 'Choose at least one topic.'),
        placeholders: z.array(z.string()).default([]),
      })
      .parse(await request.json())
    return NextResponse.json(await resolveCategoryRecipients(categoryIds, placeholders))
  } catch (err) {
    return err instanceof z.ZodError
      ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
      : errorResponse(err)
  }
}
