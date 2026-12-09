import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { requireAdmin } from '@/lib/session'
import { listUsers, updateUser } from '@/lib/users'

export const runtime = 'nodejs'

const patchSchema = z.object({
  name: z.string().optional(),
  role: z.enum(['admin', 'user']).optional(),
  active: z.boolean().optional(),
  /** Setting this resets the person's password. */
  password: z.string().optional(),
})

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdmin()
  if (actor instanceof NextResponse) return actor
  try {
    const { id } = await params
    const patch = patchSchema.parse(await request.json())
    await updateUser(id, patch, actor.id)
    return NextResponse.json({ users: await listUsers() })
  } catch (err) {
    return errorResponse(err)
  }
}
