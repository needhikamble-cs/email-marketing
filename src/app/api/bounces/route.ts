import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { getBounceStatus, isBounceConfigured, syncBounces } from '@/lib/bounces'

export const runtime = 'nodejs'

export async function GET() {
  try {
    return NextResponse.json(await getBounceStatus())
  } catch (err) {
    return errorResponse(err)
  }
}

/** "Check for bounces now". */
export async function POST() {
  try {
    if (!isBounceConfigured()) {
      return NextResponse.json(
        { error: 'Bounce reading is not set up yet. Ask IT for the Microsoft Graph details (see README, "Bounces").' },
        { status: 400 },
      )
    }
    const result = await syncBounces()
    return NextResponse.json({ result, status: await getBounceStatus() })
  } catch (err) {
    return errorResponse(err)
  }
}
