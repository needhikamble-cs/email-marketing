import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import {
  deleteTemplate,
  duplicateTemplate,
  listTemplates,
  loadTemplate,
  saveTemplate,
  setTemplateCategory,
  updateTemplate,
} from '@/lib/templates'

export const runtime = 'nodejs'

const align = z.enum(['left', 'center', 'right'])
const blockSchema = z.discriminatedUnion('type', [
  z.object({ id: z.string(), type: z.literal('heading'), text: z.string().max(500), align, size: z.enum(['large', 'medium']) }),
  z.object({ id: z.string(), type: z.literal('text'), text: z.string().max(20_000), align }),
  z.object({
    id: z.string(),
    type: z.literal('image'),
    src: z.string().max(200_000),
    alt: z.string().max(300),
    href: z.string().max(2000),
    width: z.number(),
    align,
  }),
  z.object({ id: z.string(), type: z.literal('button'), label: z.string().max(200), href: z.string().max(2000), align }),
  z.object({ id: z.string(), type: z.literal('divider') }),
  z.object({ id: z.string(), type: z.literal('spacer'), height: z.number() }),
  z.object({ id: z.string(), type: z.literal('footer'), text: z.string().max(5000) }),
])

const settingsSchema = z
  .object({
    brandColor: z.string(),
    backgroundColor: z.string(),
    fontFamily: z.enum(['sans', 'serif']),
    contentWidth: z.number(),
  })
  .partial()

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Give the template a name.'),
  subject: z.string().max(998).optional(),
  category: z.string().max(80).optional(),
  mode: z.enum(['blocks', 'html']).optional(),
  html: z.string().max(5 * 1024 * 1024).optional(),
  blocks: z.array(blockSchema).max(200).optional(),
  settings: settingsSchema.optional(),
})

function fail(err: unknown) {
  return err instanceof z.ZodError
    ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    : errorResponse(err)
}

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (id) {
      const { entry, html, blocks, settings } = await loadTemplate(id)
      return NextResponse.json({ template: entry, html, blocks, settings })
    }
    return NextResponse.json({ templates: await listTemplates() })
  } catch (err) {
    return errorResponse(err)
  }
}

/** Create a template, or duplicate one when `duplicateOf` is given. */
export async function POST(request: Request) {
  try {
    const raw = await request.json()
    if (raw && typeof raw.duplicateOf === 'string') {
      return NextResponse.json({ template: await duplicateTemplate(raw.duplicateOf) })
    }
    return NextResponse.json({ template: await saveTemplate(bodySchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await request.json()
    const id = z.string().min(1, 'Missing template id.').parse(raw?.id)
    return NextResponse.json({ template: await updateTemplate(id, bodySchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing template id.' }, { status: 400 })
    const removed = await deleteTemplate(id)
    if (!removed) return NextResponse.json({ error: 'Template not found.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}

/** Change only the gallery category: { id, category } (category null clears it). */
export async function PATCH(request: Request) {
  try {
    const raw = await request.json()
    const id = z.string().min(1, 'Missing template id.').parse(raw?.id)
    const category = z.union([z.string().max(80), z.null()]).parse(raw?.category ?? null)
    return NextResponse.json({ template: await setTemplateCategory(id, category) })
  } catch (err) {
    return fail(err)
  }
}
