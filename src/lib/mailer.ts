import nodemailer, { type Transporter } from 'nodemailer'
import type SMTPPool from 'nodemailer/lib/smtp-pool'
import type SMTPTransport from 'nodemailer/lib/smtp-transport'

import type { StoredSenderProfile } from './types'

export interface TransportOptions {
  /** Keep a single connection open across a batch instead of reconnecting per mail. */
  pooled?: boolean
}

export function createTransport(
  profile: Pick<StoredSenderProfile, 'host' | 'port' | 'secure' | 'authUser'>,
  password: string,
  options: TransportOptions = {},
): Transporter {
  const base: SMTPTransport.Options = {
    host: profile.host,
    port: profile.port,
    secure: profile.secure,
    auth: { user: profile.authUser, pass: password },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
    tls: {
      // Office 365 needs at least TLS 1.2; being explicit avoids a downgrade
      // negotiation failure on older Node TLS defaults.
      minVersion: 'TLSv1.2',
      // TEMPORARY: some office networks run SSL-inspecting antivirus/proxies that
      // re-sign outbound TLS with a certificate Node does not trust, causing
      // ESOCKET "self-signed certificate in certificate chain". Set
      // SMTP_ALLOW_SELF_SIGNED=true to bypass verification as a workaround —
      // this makes the connection MITM-able, so prefer installing the
      // corporate root CA (NODE_EXTRA_CA_CERTS) once IT can provide it.
      rejectUnauthorized: process.env.SMTP_ALLOW_SELF_SIGNED !== 'true',
    },
  }

  if (!options.pooled) return nodemailer.createTransport(base)

  // One connection, one message at a time. Exchange Online is far happier with
  // sequential delivery than with parallel connections, and it keeps the rate
  // limiter meaningful.
  const pooled: SMTPPool.Options = {
    ...base,
    pool: true,
    maxConnections: 1,
    maxMessages: Infinity,
  }
  return nodemailer.createTransport(pooled)
}

export interface VerifyResult {
  ok: boolean
  message: string
  /** Raw SMTP code, e.g. "EAUTH" or "535". Useful for diagnosing O365 lockouts. */
  code?: string
  rawError?: string
  /** Set when we recognise the failure and can tell the user what to do. */
  hint?: string
}

/**
 * Known failure modes, translated into something actionable. The raw error is
 * always returned alongside so nothing is hidden.
 */
function hintFor(raw: string): string | undefined {
  const text = raw.toLowerCase()

  if (text.includes('smtpclientauthentication is disabled') || text.includes('5.7.139')) {
    return (
      'Microsoft has SMTP AUTH switched off for this mailbox. An app password will not help — ' +
      'your IT team has to enable SMTP AUTH for the mailbox in the Microsoft 365 admin centre, ' +
      'or you will need to send through a different account or provider.'
    )
  }
  if (text.includes('basic authentication is disabled') || text.includes('5.7.57')) {
    return (
      'Basic authentication is disabled on this tenant. Ask IT whether SMTP AUTH can be enabled ' +
      'for this mailbox, or use a different sending account.'
    )
  }
  if (text.includes('invalid login') || text.includes('535') || text.includes('eauth')) {
    return (
      'The username or password was rejected. If the account has 2FA, you must use an app password, ' +
      'not your normal sign-in password. Check that the username matches the full email address.'
    )
  }
  if (text.includes('enotfound') || text.includes('getaddrinfo')) {
    return 'The SMTP host name could not be resolved. Check the host spelling and your internet connection.'
  }
  if (text.includes('etimedout') || text.includes('econnrefused')) {
    return (
      'Could not reach the SMTP server. Port 587 may be blocked by your firewall, antivirus or ' +
      'office network. Try from a different network to confirm.'
    )
  }
  if (text.includes('wrong version number') || text.includes('ssl')) {
    return (
      'TLS mismatch. Use port 587 with the secure/SSL toggle OFF (STARTTLS), or port 465 with it ON.'
    )
  }
  return undefined
}

export async function verifyConnection(
  profile: Pick<StoredSenderProfile, 'host' | 'port' | 'secure' | 'authUser'>,
  password: string,
): Promise<VerifyResult> {
  const transporter = createTransport(profile, password)
  try {
    await transporter.verify()
    return { ok: true, message: 'Connected and authenticated successfully.' }
  } catch (err) {
    const error = err as Error & { code?: string; responseCode?: number; response?: string }
    const raw = [error.response, error.message].filter(Boolean).join(' — ')
    return {
      ok: false,
      message: error.message || 'Connection failed.',
      code: error.code ?? (error.responseCode ? String(error.responseCode) : undefined),
      rawError: raw,
      hint: hintFor(raw),
    }
  } finally {
    transporter.close()
  }
}

/** Classifies a send failure so the runner knows whether retrying is worthwhile. */
export function isTransientError(err: unknown): boolean {
  const error = err as Error & { code?: string; responseCode?: number }
  const code = error?.code ?? ''
  const responseCode = error?.responseCode ?? 0

  // SMTP 4xx means "try again later". 5xx is a permanent rejection.
  if (responseCode >= 400 && responseCode < 500) return true
  if (responseCode >= 500) return false

  return ['ECONNRESET', 'ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'EAI_AGAIN', 'ETIMEOUT'].includes(
    code,
  )
}

/** Auth failures are fatal for the whole run — retrying 500 times will not fix them. */
export function isFatalAuthError(err: unknown): boolean {
  const error = err as Error & { code?: string; responseCode?: number }
  if (error?.code === 'EAUTH') return true
  return error?.responseCode === 535 || error?.responseCode === 530
}

export function describeSendError(err: unknown): string {
  const error = err as Error & { code?: string; responseCode?: number; response?: string }
  const parts = [
    error?.responseCode ? `SMTP ${error.responseCode}` : error?.code,
    error?.response || error?.message,
  ].filter(Boolean)
  return parts.join(': ') || 'Unknown error'
}
