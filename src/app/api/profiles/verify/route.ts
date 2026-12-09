import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { verifyConnection } from '@/lib/mailer'
import { getProfileWithPassword } from '@/lib/profiles'

export const runtime = 'nodejs'
// A refused connection can sit for the full connection timeout.
export const maxDuration = 60

const schema = z
  .object({
    // Either verify a saved profile...
    profileId: z.string().optional(),
    // ...or verify credentials that have not been saved yet.
    host: z.string().trim().optional(),
    port: z.coerce.number().int().min(1).max(65535).optional(),
    secure: z.boolean().optional(),
    authUser: z.string().trim().optional(),
    password: z.string().optional(),
  })
  .refine((v) => v.profileId || (v.host && v.port && v.authUser && v.password), {
    message: 'Provide either a saved profile, or host, port, username and password.',
  })

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json())

    if (input.profileId) {
      const { profile, password } = await getProfileWithPassword(input.profileId)
      return NextResponse.json(await verifyConnection(profile, password))
    }

    return NextResponse.json(
      await verifyConnection(
        {
          host: input.host!,
          port: input.port!,
          secure: input.secure ?? false,
          authUser: input.authUser!,
        },
        input.password!,
      ),
    )
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}
