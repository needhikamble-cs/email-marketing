import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import {
  createTemplateCategory,
  deleteTemplateCategory,
  listTemplateCategories,
  renameTemplateCategory,
} from '@/lib/templateCategoriesDb'

export const runtime = 'nodejs'

const fail = (err: unknown) =>
  err instanceof z.ZodError ? NextResponse.json({ error: 'Invalid input.' }, { status: 400 }) : errorResponse(err)

export async function GET() {
  try {
    return NextResponse.json({ categories: await listTemplateCategories() })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const { name } = z.object({ name: z.string().max(200) }).parse(await request.json())
    return NextResponse.json({ category: await createTemplateCategory(name) })
  } catch (err) {
    return fail(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const body = z.object({ id: z.string().min(1), name: z.string().max(200) }).parse(await request.json())
    return NextResponse.json({ ok: true, ...(await renameTemplateCategory(body.id, body.name)) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing category id.' }, { status: 400 })
    return NextResponse.json({ ok: true, ...(await deleteTemplateCategory(id)) })
  } catch (err) {
    return fail(err)
  }
}
