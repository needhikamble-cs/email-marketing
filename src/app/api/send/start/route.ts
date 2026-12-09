import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { markCampaignStarted } from '@/lib/campaigns'
import { sendBlockMessage } from '@/lib/baseUrlMessages'
import { getProfile } from '@/lib/profiles'
import { localLinksAllowed, localLinksOutsiders, publicBaseUrl, sendBlockProblem } from '@/lib/trackingSign'
import { validateRows } from '@/lib/mapping'
import { hasBlockers, runPreflight } from '@/lib/preflight'
import { getActiveRunId, startRun } from '@/lib/runner'
import { loadSuppressionSet } from '@/lib/suppression'

export const runtime = 'nodejs'

const schema = z.object({
  /** The saved campaign this send belongs to (optional). */
  campaignId: z.string().optional(),
  profileId: z.string().min(1, 'Choose a sender profile.'),
  campaignName: z.string().trim().min(1, 'Give the campaign a name.'),
  subject: z.string().trim().min(1, 'The subject cannot be empty.'),
  html: z.string().min(1, 'No HTML content.'),
  replyTo: z.string().optional(),
  placeholders: z.array(z.string()),
  mapping: z.record(z.string(), z.string()),
  emailColumn: z.string().min(1, 'Choose the recipient email column.'),
  headers: z.array(z.string()),
  rows: z.array(z.record(z.string(), z.string())).min(1, 'There are no recipients.'),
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
  ratePerMinute: z.coerce.number().int().min(1).max(120).default(25),
  maxRetries: z.coerce.number().int().min(0).max(5).default(2),
  allowDuplicates: z.boolean().default(false),
  trackEngagement: z.boolean().default(true),
  /** The user has seen and accepted the non-blocking warnings. */
  acknowledgedWarnings: z.boolean().default(false),
})

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json())

    // Links to this computer or over plain http cannot work for recipients: refuse the send.
    const baseProblem = sendBlockProblem()
    if (baseProblem || !publicBaseUrl()) {
      return NextResponse.json({ error: sendBlockMessage(baseProblem || 'missing'), code: 'base-url' }, { status: 400 })
    }

    if (getActiveRunId()) {
      return NextResponse.json(
        { error: 'A send is already running. Stop it before starting another.' },
        { status: 409 },
      )
    }

    // Validate server-side as well as in the browser. The browser state could
    // be stale — the suppression list in particular may have changed since the
    // mapping screen was filled in.
    const suppressed = await loadSuppressionSet()
    const validation = validateRows({
      rows: input.rows,
      placeholders: input.placeholders,
      mapping: input.mapping,
      emailColumn: input.emailColumn,
      suppressed,
      allowDuplicates: input.allowDuplicates,
    })

    if (validation.blockers.length > 0) {
      return NextResponse.json({ error: validation.blockers.join(' ') }, { status: 400 })
    }

    const issues = runPreflight({
      html: input.html,
      subject: input.subject,
      mappedPlaceholders: Object.keys(input.mapping).filter((k) => input.mapping[k]),
    })
    // Development mode: links point at this computer, so only the sender's own colleagues may be mailed.
    if (localLinksAllowed()) {
      const profile = await getProfile(input.profileId)
      const outsiders = localLinksOutsiders(
        profile?.fromEmail ?? '',
        validation.rows.filter((r) => r.sendable && !r.suppressed).map((r) => r.email),
      )
      if (outsiders.length > 0) {
        return NextResponse.json(
          {
            error:
              `Development mode is on (PUBLIC_BASE_URL points at this computer), so you can only send to addresses at your own sender domain. ` +
              `${outsiders.length} recipient${outsiders.length === 1 ? ' is' : 's are'} outside it. Remove them, or set PUBLIC_BASE_URL to the public https address to send to clients.`,
            code: 'dev-mode-recipients',
          },
          { status: 400 },
        )
      }
    }
    if (hasBlockers(issues)) {
      const blocking = issues.filter((i) => i.severity === 'block')
      return NextResponse.json(
        { error: blocking.map((i) => `${i.title}: ${i.detail}`).join(' ') },
        { status: 400 },
      )
    }
    if (!input.acknowledgedWarnings && issues.length > 0) {
      return NextResponse.json(
        { error: 'There are unacknowledged warnings on this campaign.', issues },
        { status: 400 },
      )
    }

    const { runId } = await startRun({
      campaignId: input.campaignId,
      profileId: input.profileId,
      campaignName: input.campaignName,
      subject: input.subject,
      html: input.html,
      replyTo: input.replyTo,
      rows: validation.rows,
      originalHeaders: input.headers,
      originalRows: input.rows,
      attachments: input.attachments,
      ratePerMinute: input.ratePerMinute,
      maxRetries: input.maxRetries,
      trackEngagement: input.trackEngagement,
    })

    if (input.campaignId) {
      await markCampaignStarted(input.campaignId, runId, validation.summary.sendable).catch(() => {})
    }

    return NextResponse.json({ runId, summary: validation.summary })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
    }
    return errorResponse(err)
  }
}
