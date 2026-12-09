import { NextResponse } from 'next/server'

import { hasAppSecret } from '@/lib/crypto'
import { getActiveRunId } from '@/lib/runner'
import { localLinksAllowed, publicBaseUrl, sendBlockProblem } from '@/lib/trackingSign'

export const runtime = 'nodejs'

/**
 * Non-secret defaults the UI needs at load: env-provided form pre-fills, the
 * configured send rate, and whether APP_SECRET is set (which gates saving a
 * profile at all). No password is ever included here.
 */
export async function GET() {
  return NextResponse.json({
    appSecretConfigured: hasAppSecret(),
    activeRunId: getActiveRunId(),
    publicBaseUrl: publicBaseUrl(),
    baseUrlProblem: sendBlockProblem(),
    // true = development mode: links point at this computer and sends are limited to the sender's own domain.
    localLinks: localLinksAllowed(),
    defaults: {
      host: process.env.DEFAULT_SMTP_HOST ?? 'smtp.office365.com',
      port: Number(process.env.DEFAULT_SMTP_PORT ?? 587),
      secure: process.env.DEFAULT_SMTP_SECURE === 'true',
      fromName: process.env.DEFAULT_FROM_NAME ?? '',
      fromEmail: process.env.DEFAULT_FROM_EMAIL ?? '',
      replyTo: process.env.DEFAULT_REPLY_TO ?? '',
      ratePerMinute: Number(process.env.SEND_RATE_PER_MINUTE ?? 25),
      maxRetries: Number(process.env.SEND_MAX_RETRIES ?? 2),
    },
  })
}
