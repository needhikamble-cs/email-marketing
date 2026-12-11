import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { buildDashboard, parseRange } from '@/lib/dashboard'

export const runtime = 'nodejs'

/** ?range=7|30|90|365, or ?from=YYYY-MM-DD&to=YYYY-MM-DD (IST days). */
export async function GET(request: Request) {
  try {
    const range = parseRange(new URL(request.url).searchParams)
    return NextResponse.json(await buildDashboard(range))
  } catch (err) {
    return errorResponse(err)
  }
}
