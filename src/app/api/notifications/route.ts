import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { buildNotifications } from '@/lib/notifications'

export const runtime = 'nodejs'

export async function GET() {
  try {
    return NextResponse.json({ items: await buildNotifications() })
  } catch (err) {
    return errorResponse(err)
  }
}
