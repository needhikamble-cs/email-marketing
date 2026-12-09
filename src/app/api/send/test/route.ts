import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { describeSendError } from '@/lib/mailer'
import { sendTestEmail } from '@/lib/runner'

export const runtime = 'nodejs'
export const maxDuration = 90

const schema = z.object({
  profileId: z.string().min(1),
  to: z.string().trim().email('Enter a valid test recipient address.'),
  subject: z.string().min(1, 'The subject cannot be empty.'),
  html: z.string().min(1),
  values: z.record(z.string(), z.string()),
  replyTo: z.string().optional(),
  attachments: z
    .array(
      z.object({
        filename: z.string(),
        storedAs: z.string(),
        sizeBytes: z.number(),
        contentType: z.string(),
      }),
    )
    .default([]),
})

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json())
    try {
      const { messageId } = await sendTestEmail(input)
      return NextResponse.json({
        ok: true,
        messageId,
        message: `Test message sent to ${input.to}. Check the inbox, and the spam folder.`,
      })
    } catch (err) {
      // A failed test is an expected outcome, not a server fault — return the
      // SMTP detail so it can be acted on.
      return NextResponse.json({ ok: false, error: describeSendError(err) }, { status: 200 })
    }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}
