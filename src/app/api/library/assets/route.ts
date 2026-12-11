import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { listAssets, publicImagePath, uploadAssets } from '@/lib/library'
import { FILE_TYPES, IMAGE_TYPES, MAX_FILE_BYTES, MAX_IMAGE_BYTES, type AssetKind } from '@/lib/libraryRules'
import { requireUser } from '@/lib/session'
import { baseUrlProblem, publicBaseUrl } from '@/lib/trackingSign'

export const runtime = 'nodejs'

const kindSchema = z.enum(['image', 'file'])

/** Everything the Library pages need in one call: items, folders, storage used, and the public address images will use. */
export async function GET(request: Request) {
  try {
    const kind = kindSchema.parse(new URL(request.url).searchParams.get('kind') ?? 'image') as AssetKind
    const data = await listAssets(kind)
    const base = publicBaseUrl()
    return NextResponse.json({
      ...data,
      // The address an email uses for each image, so pickers do not have to rebuild it.
      assets: data.assets.map((a) => ({ ...a, publicUrl: kind === 'image' && base ? `${base}${publicImagePath(a)}` : null })),
      publicBaseUrl: publicBaseUrl(),
      baseUrlProblem: baseUrlProblem(),
      limits: { maxBytes: kind === 'image' ? MAX_IMAGE_BYTES : MAX_FILE_BYTES, types: Object.keys(kind === 'image' ? IMAGE_TYPES : FILE_TYPES) },
    })
  } catch (err) {
    return err instanceof z.ZodError ? NextResponse.json({ error: 'Unknown library type.' }, { status: 400 }) : errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireUser()
    if (actor instanceof NextResponse) return actor
    const form = await request.formData()
    const kind = kindSchema.parse(form.get('kind')) as AssetKind
    const folder = form.get('folderId')
    const files = form.getAll('files').filter((f): f is File => f instanceof File)
    const result = await uploadAssets(kind, files, typeof folder === 'string' && folder ? folder : null, actor.id)
    // Nothing saved at all is a failure the person must see; a partial save reports the rejects alongside.
    if (result.saved.length === 0) {
      return NextResponse.json({ error: result.rejected.map((r) => r.reason).join(' '), rejected: result.rejected }, { status: 400 })
    }
    return NextResponse.json(result)
  } catch (err) {
    return err instanceof z.ZodError ? NextResponse.json({ error: 'Unknown library type.' }, { status: 400 }) : errorResponse(err)
  }
}
