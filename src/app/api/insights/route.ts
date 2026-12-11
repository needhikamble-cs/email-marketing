import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { parseRange } from '@/lib/dashboard'
import { answerQuestion, buildInsights } from '@/lib/insights'

export const runtime = 'nodejs'

/** ?range=7|30|90|365, or ?from=YYYY-MM-DD&to=YYYY-MM-DD. Read-only: it only reads the database. */
export async function GET(request: Request) {
  try {
    const range = parseRange(new URL(request.url).searchParams)
    return NextResponse.json(await buildInsights(range))
  } catch (err) {
    return errorResponse(err)
  }
}

const askSchema = z.object({
  question: z.string().trim().min(1, 'Type a question.').max(300, 'Please keep the question under 300 characters.'),
  range: z.string().max(10).optional(),
  from: z.string().max(10).optional(),
  to: z.string().max(10).optional(),
})

/** Answers one question from the database. The question is not stored. */
export async function POST(request: Request) {
  try {
    const body = askSchema.parse(await request.json())
    const params = new URLSearchParams()
    if (body.from && body.to) {
      params.set('from', body.from)
      params.set('to', body.to)
    } else if (body.range) params.set('range', body.range)
    return NextResponse.json(await answerQuestion(body.question, parseRange(params)))
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    return errorResponse(err)
  }
}
