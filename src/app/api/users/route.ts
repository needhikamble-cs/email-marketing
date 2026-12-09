import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { requireAdmin } from '@/lib/session'
import { createUser, listUsers } from '@/lib/users'

export const runtime = 'nodejs'

const createSchema = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
  role: z.enum(['admin', 'user']),
})

export async function GET() {
  const actor = await requireAdmin()
  if (actor instanceof NextResponse) return actor
  try {
    return NextResponse.json({ users: await listUsers() })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  const actor = await requireAdmin()
  if (actor instanceof NextResponse) return actor
  try {
    const input = createSchema.parse(await request.json())
    const user = await createUser(input)
    return NextResponse.json({ user, users: await listUsers() })
  } catch (err) {
    return errorResponse(err)
  }
}
