import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { createCategory, deleteCategory, listCategories, updateCategory } from '@/lib/categories'

export const runtime = 'nodejs'

const nameSchema = z.string().trim().min(1, 'Give the topic a name.')
const descriptionSchema = z.string().max(500, 'The description is too long.')

function fail(err: unknown) {
  return err instanceof z.ZodError
    ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    : errorResponse(err)
}

export async function GET() {
  try {
    return NextResponse.json({ categories: await listCategories() })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const { name, description } = z.object({ name: nameSchema, description: descriptionSchema.optional() }).parse(await request.json())
    return NextResponse.json({ category: await createCategory(name, description) })
  } catch (err) {
    return fail(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const { id, name, description } = z
      .object({ id: z.string().min(1), name: nameSchema.optional(), description: descriptionSchema.optional() })
      .parse(await request.json())
    if (name === undefined && description === undefined) {
      return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 })
    }
    return NextResponse.json({ category: await updateCategory(id, { name, description }) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing topic id.' }, { status: 400 })
    const res = await deleteCategory(id)
    if (!res) return NextResponse.json({ error: 'Topic not found.' }, { status: 404 })
    return NextResponse.json({ ok: true, ...res })
  } catch (err) {
    return errorResponse(err)
  }
}
