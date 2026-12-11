import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { deleteWorkflow, duplicateWorkflow, listWorkflows, saveWorkflow, updateWorkflow } from '@/lib/workflowsDb'

export const runtime = 'nodejs'

const stepSchema = z.object({
  id: z.string().min(1).max(60),
  type: z.enum(['send_email', 'wait', 'condition', 'add_to_list', 'add_to_topic']),
  templateId: z.string().max(80).optional(),
  templateName: z.string().max(200).optional(),
  amount: z.number().int().min(1).max(365).optional(),
  unit: z.enum(['hours', 'days']).optional(),
  check: z.enum(['opened', 'not_opened', 'clicked', 'not_clicked']).optional(),
  refId: z.string().max(80).optional(),
  refName: z.string().max(200).optional(),
})

const draftSchema = z.object({
  name: z.string().trim().min(1, 'Give the workflow a name.').max(120, 'Keep the name under 120 characters.'),
  description: z.string().trim().max(500, 'Keep the description under 500 characters.').default(''),
  trigger: z.object({
    type: z.enum(['list_join', 'topic_join', 'link_click', 'date_field', 'manual']),
    detail: z.string().trim().max(200).default(''),
  }),
  steps: z.array(stepSchema).min(1, 'Add at least one step.').max(30, 'A workflow can have up to 30 steps.'),
})

const fail = (err: unknown) =>
  err instanceof z.ZodError ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 }) : errorResponse(err)

export async function GET() {
  try {
    return NextResponse.json({ workflows: await listWorkflows() })
  } catch (err) {
    return errorResponse(err)
  }
}

/** Create a workflow, or copy one when `duplicateOf` is given. */
export async function POST(request: Request) {
  try {
    const raw = await request.json()
    if (raw && typeof raw.duplicateOf === 'string') return NextResponse.json({ workflow: await duplicateWorkflow(raw.duplicateOf) })
    return NextResponse.json({ workflow: await saveWorkflow(draftSchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await request.json()
    const id = z.string().min(1, 'Missing workflow id.').parse(raw?.id)
    return NextResponse.json({ workflow: await updateWorkflow(id, draftSchema.parse(raw)) })
  } catch (err) {
    return fail(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing workflow id.' }, { status: 400 })
    if (!(await deleteWorkflow(id))) return NextResponse.json({ error: 'That workflow no longer exists.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
