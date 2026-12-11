import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { createFolder, deleteFolder, renameFolder } from '@/lib/library'

export const runtime = 'nodejs'

const fail = (err: unknown) =>
  err instanceof z.ZodError ? NextResponse.json({ error: 'Invalid input.' }, { status: 400 }) : errorResponse(err)

export async function POST(request: Request) {
  try {
    const body = z.object({ kind: z.enum(['image', 'file']), name: z.string().max(100) }).parse(await request.json())
    return NextResponse.json({ folder: await createFolder(body.kind, body.name) })
  } catch (err) {
    return fail(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const body = z.object({ id: z.string().min(1), name: z.string().max(100) }).parse(await request.json())
    await renameFolder(body.id, body.name)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing folder id.' }, { status: 400 })
    return NextResponse.json({ ok: true, moved: await deleteFolder(id) })
  } catch (err) {
    return fail(err)
  }
}
