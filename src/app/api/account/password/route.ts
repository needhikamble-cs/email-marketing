import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { requireUser } from '@/lib/session'
import { changeOwnPassword } from '@/lib/users'

export const runtime = 'nodejs'

const schema = z.object({ currentPassword: z.string(), newPassword: z.string() })

export async function POST(request: Request) {
  const actor = await requireUser()
  if (actor instanceof NextResponse) return actor
  try {
    const { currentPassword, newPassword } = schema.parse(await request.json())
    await changeOwnPassword(actor.id, currentPassword, newPassword)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
