import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { validateRows } from '@/lib/mapping'
import { runPreflight } from '@/lib/preflight'
import { loadSuppressionSet } from '@/lib/suppression'

export const runtime = 'nodejs'

const schema = z.object({
  html: z.string(),
  subject: z.string(),
  placeholders: z.array(z.string()),
  mapping: z.record(z.string(), z.string()),
  emailColumn: z.string(),
  rows: z.array(z.record(z.string(), z.string())),
  allowDuplicates: z.boolean().default(false),
})

/**
 * Re-runs mapping validation and preflight together. Called whenever the
 * mapping or subject changes, so the "can I send?" answer is always current.
 */
export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json())
    const suppressed = await loadSuppressionSet()

    const validation = validateRows({
      rows: input.rows,
      placeholders: input.placeholders,
      mapping: input.mapping,
      emailColumn: input.emailColumn,
      suppressed,
      allowDuplicates: input.allowDuplicates,
    })

    const issues = runPreflight({
      html: input.html,
      subject: input.subject,
      mappedPlaceholders: Object.keys(input.mapping).filter((k) => input.mapping[k]),
    })

    return NextResponse.json({ ...validation, issues })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}
