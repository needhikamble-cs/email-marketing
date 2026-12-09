import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { hasAppSecret } from '@/lib/crypto'
import { deleteProfile, listProfiles, upsertProfile } from '@/lib/profiles'

export const runtime = 'nodejs'

const profileSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1, 'Give this profile a name.'),
  fromName: z.string().trim().default(''),
  fromEmail: z.string().trim().email('Enter a valid from address.'),
  replyTo: z.union([z.string().trim().email(), z.literal('')]).default(''),
  host: z.string().trim().min(1, 'SMTP host is required.'),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean(),
  authUser: z.string().trim().default(''),
  password: z.string().optional(),
})

export async function GET() {
  try {
    return NextResponse.json({
      profiles: await listProfiles(),
      appSecretConfigured: hasAppSecret(),
    })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const parsed = profileSchema.parse(await request.json())
    const profile = await upsertProfile(parsed)
    return NextResponse.json({ profile })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing profile id.' }, { status: 400 })
    const removed = await deleteProfile(id)
    if (!removed) return NextResponse.json({ error: 'Profile not found.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
