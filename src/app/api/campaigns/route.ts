import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import {
  deleteCampaign,
  duplicateCampaign,
  getCampaign,
  listCampaigns,
  saveDraft,
} from '@/lib/campaigns'

export const runtime = 'nodejs'

const draftSchema = z.object({
  name: z.string().max(200).default(''),
  step: z.number().int().min(0).max(4).default(0),
  state: z.record(z.string(), z.unknown()),
  rows: z.array(z.record(z.string(), z.string())).max(20_000).optional(),
  recipientCount: z.number().int().min(0).default(0),
})

function fail(err: unknown) {
  return err instanceof z.ZodError
    ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    : errorResponse(err)
}

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (id) return NextResponse.json(await getCampaign(id))
    return NextResponse.json({ campaigns: await listCampaigns() })
  } catch (err) {
    return errorResponse(err)
  }
}

/** Create a draft, or copy a campaign when `duplicateOf` is given. */
export async function POST(request: Request) {
  try {
    const raw = await request.json()
    if (raw && typeof raw.duplicateOf === 'string') {
      return NextResponse.json({ campaign: await duplicateCampaign(raw.duplicateOf) })
    }
    return NextResponse.json({ campaign: await saveDraft(null, draftSchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

/** Auto-save: update an existing draft. */
export async function PUT(request: Request) {
  try {
    const raw = await request.json()
    const id = z.string().min(1, 'Missing campaign id.').parse(raw?.id)
    return NextResponse.json({ campaign: await saveDraft(id, draftSchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing campaign id.' }, { status: 400 })
    if (!(await deleteCampaign(id))) {
      return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
