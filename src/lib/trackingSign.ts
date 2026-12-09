import crypto from 'node:crypto'

import type { BaseUrlProblem } from './baseUrlMessages'

export type { BaseUrlProblem }

/**
 * Click links carry the destination URL, so they are signed. Without a
 * signature anyone could build a link on our domain that redirects anywhere
 * (an "open redirect", useful for phishing).
 */

function key(): Buffer {
  const secret = process.env.APP_SECRET?.trim()
  if (!secret || secret.length < 16) {
    throw new Error('APP_SECRET is not set, so tracking links cannot be signed.')
  }
  return crypto.createHmac('sha256', 'envirocare-tracking-v1').update(secret).digest()
}

export const encodeUrl = (url: string) => Buffer.from(url, 'utf8').toString('base64url')
export const decodeUrl = (b64: string) => Buffer.from(b64, 'base64url').toString('utf8')

export function signUrl(token: string, url: string): string {
  return crypto.createHmac('sha256', key()).update(`${token}\n${url}`).digest('base64url').slice(0, 22)
}

export function verifyUrl(token: string, url: string, sig: string): boolean {
  const expected = Buffer.from(signUrl(token, url))
  const given = Buffer.from(sig ?? '')
  return expected.length === given.length && crypto.timingSafeEqual(expected, given)
}

export const newToken = () => crypto.randomBytes(16).toString('base64url')

/** PUBLIC_BASE_URL without a trailing slash, or '' when unset/invalid. */
export function publicBaseUrl(): string {
  const raw = (process.env.PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '')
  return /^https?:\/\/[^\s/]+/i.test(raw) ? raw : ''
}


export function baseUrlProblem(): BaseUrlProblem {
  const base = publicBaseUrl()
  if (!base) return 'missing'
  if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(base)) return 'local'
  if (base.startsWith('http://')) return 'insecure'
  return ''
}

/**
 * Open pixels, click links and the unsubscribe link all point at PUBLIC_BASE_URL.
 * If that is this computer or plain http, no recipient can use any of them, and the
 * report would show zero opens and clicks with nothing wrong on screen. So a real
 * campaign is refused until it is a public https address.
 *
 * DEVELOPMENT MODE: ALLOW_LOCAL_BASE_URL=true lifts the block while the address is localhost,
 * a private address or plain http, so the team can test with their own mailboxes before there
 * is a public https address. It never lifts the block when PUBLIC_BASE_URL is empty. While it
 * is active the send route only allows addresses on the sender's own domain (see
 * localLinksOutsiders), so no client ever receives an unsubscribe link that cannot work.
 */
export function localLinksAllowed(): boolean {
  const p = baseUrlProblem()
  return process.env.ALLOW_LOCAL_BASE_URL === 'true' && (p === 'local' || p === 'insecure')
}

export function sendBlockProblem(): BaseUrlProblem {
  return localLinksAllowed() ? '' : baseUrlProblem()
}

/** Addresses NOT on the sender's domain. In development mode these may not be sent to. */
export function localLinksOutsiders(senderEmail: string, recipients: string[]): string[] {
  const domain = senderEmail.split('@')[1]?.trim().toLowerCase() ?? ''
  if (!domain) return recipients
  return recipients.filter((r) => r.split('@')[1]?.trim().toLowerCase() !== domain)
}
