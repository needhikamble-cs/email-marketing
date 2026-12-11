import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { copyToCampaignAttachment } from '@/lib/library'

export const runtime = 'nodejs'

/** Gives a campaign its own copy of a Library file. Returns the same shape the upload route does. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    return NextResponse.json({ attachment: await copyToCampaignAttachment(id) })
  } catch (err) {
    return errorResponse(err)
  }
}
