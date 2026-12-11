import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { deleteForm, duplicateForm, listForms, saveForm, updateForm } from '@/lib/formsDb'

export const runtime = 'nodejs'

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colours must look like #0d6e4a.')

const fieldSchema = z.object({
  id: z.string().min(1).max(60),
  label: z.string().trim().min(1, 'Every field needs a label.').max(200),
  type: z.enum(['text', 'email', 'tel', 'textarea', 'select', 'checkbox']),
  required: z.boolean(),
  placeholder: z.string().max(200).default(''),
  options: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
})

const draftSchema = z.object({
  name: z.string().trim().min(1, 'Give the form a name.').max(120, 'Keep the name under 120 characters.'),
  kind: z.enum(['signup', 'subscription', 'contact']),
  title: z.string().trim().max(200).default(''),
  intro: z.string().trim().max(600).default(''),
  fields: z.array(fieldSchema).min(1, 'Add at least one field.').max(20, 'A form can have up to 20 fields.'),
  buttonLabel: z.string().trim().max(60).default('Submit'),
  actionUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || /^https?:\/\/[^\s"'<>]+$/i.test(v), 'The form address must start with http:// or https://.')
    .default(''),
  style: z.object({
    accent: hex,
    background: hex,
    textColor: hex,
    radius: z.number().min(0).max(24),
    width: z.number().min(280).max(720),
    font: z.enum(['sans', 'serif']),
  }),
})

const fail = (err: unknown) =>
  err instanceof z.ZodError ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 }) : errorResponse(err)

export async function GET() {
  try {
    return NextResponse.json({ forms: await listForms() })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const raw = await request.json()
    if (raw && typeof raw.duplicateOf === 'string') return NextResponse.json({ form: await duplicateForm(raw.duplicateOf) })
    return NextResponse.json({ form: await saveForm(draftSchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await request.json()
    const id = z.string().min(1, 'Missing form id.').parse(raw?.id)
    return NextResponse.json({ form: await updateForm(id, draftSchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing form id.' }, { status: 400 })
    if (!(await deleteForm(id))) return NextResponse.json({ error: 'That form no longer exists.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
