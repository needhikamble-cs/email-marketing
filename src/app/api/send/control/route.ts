import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { control, getRun } from '@/lib/runner'

export const runtime = 'nodejs'

const schema = z.object({
  runId: z.string().min(1),
  action: z.enum(['pause', 'resume', 'stop']),
})

export async function POST(request: Request) {
  try {
    const { runId, action } = schema.parse(await request.json())
    const progress = control(runId, action)
    if (!progress) return NextResponse.json({ error: 'Run not found.' }, { status: 404 })
    return NextResponse.json({ progress })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}

/** Snapshot fallback for when the SSE connection drops. */
export async function GET(request: Request) {
  const runId = new URL(request.url).searchParams.get('runId')
  if (!runId) return NextResponse.json({ error: 'Missing runId.' }, { status: 400 })
  const run = getRun(runId)
  if (!run) return NextResponse.json({ error: 'Run not found.' }, { status: 404 })
  return NextResponse.json({ run })
}
