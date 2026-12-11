import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { deleteAsset, getAsset, imageUsage, publicImagePath, updateAsset } from '@/lib/library'
import { baseUrlProblem, publicBaseUrl } from '@/lib/trackingSign'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }

/** One item, plus where an image is used (so the delete warning can name the templates). */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const doc = await getAsset(id)
    if (!doc) return NextResponse.json({ error: 'That file no longer exists.' }, { status: 404 })
    const { storedAs: _s, _id: _i, ...asset } = doc as typeof doc & { _id?: unknown }
    const usage = doc.kind === 'image' ? await imageUsage(id) : []
    const path = doc.kind === 'image' ? publicImagePath(doc) : null
    return NextResponse.json({
      asset,
      usage,
      publicPath: path,
      publicUrl: path && publicBaseUrl() ? `${publicBaseUrl()}${path}` : null,
      baseUrlProblem: baseUrlProblem(),
    })
  } catch (err) {
    return errorResponse(err)
  }
}

const patchSchema = z.object({
  name: z.string().max(200).optional(),
  folderId: z.string().nullable().optional(),
})

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const body = patchSchema.parse(await request.json())
    return NextResponse.json({ asset: await updateAsset(id, body) })
  } catch (err) {
    return err instanceof z.ZodError ? NextResponse.json({ error: 'Invalid input.' }, { status: 400 }) : errorResponse(err)
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    if (!(await deleteAsset(id))) return NextResponse.json({ error: 'That file no longer exists.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
