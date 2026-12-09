/**
 * Reads bounce (non-delivery) emails. Pure text handling, no imports, so it is
 * tested offline against sample bounce messages.
 *
 * Bounce wording varies by mail system, so this is best-effort. When it cannot
 * tell, it says so (`code` missing) instead of inventing a reason.
 */

export interface BounceInfo {
  type: 'hard' | 'soft'
  /** Enhanced status code such as 5.1.1, when the message contained one. */
  code?: string
  reason: string
  /** The address itself is bad (does not exist). Safe grounds to stop mailing it. */
  addressFailure: boolean
}

const BOUNCE_SUBJECT =
  /undeliver|delivery status notification|delivery (has )?failed|mail delivery (failed|system)|returned mail|failure notice|could not be delivered|couldn'?t be delivered|not delivered|delivery problem/i
const BOUNCE_SENDER = /mailer-daemon|postmaster|microsoftexchange[0-9a-f]+/i
const AUTO_REPLY = /automatic reply|out of office|auto-?reply|autoreply|vacation/i

export function looksLikeBounce(input: { from?: string; subject?: string }): boolean {
  const subject = input.subject ?? ''
  if (AUTO_REPLY.test(subject)) return false
  return BOUNCE_SENDER.test(input.from ?? '') || BOUNCE_SUBJECT.test(subject)
}

/**
 * What a delivery-status email from the mail system says.
 *   delivered : the message reached the recipient's mailbox (a real delivery receipt)
 *   relayed   : handed to another server that will not report back. NOT proof of delivery
 *   delayed   : still trying
 *   failed    : a bounce (see classifyBounce)
 *   unknown   : not a delivery-status email at all
 *
 * Success and relay receipts are accepted ONLY from mail-system senders (postmaster,
 * mailer-daemon, Exchange), so a person writing "Delivered: invoice" cannot fake one.
 * Wording differs between mail systems: the machine-readable "Action:" line is
 * preferred when present, then the subject, then the body text.
 */
export type DsnKind = 'delivered' | 'relayed' | 'delayed' | 'failed' | 'unknown'

export function classifyDsn(input: { from?: string; subject?: string; text: string }): DsnKind {
  const subject = (input.subject ?? '').trim()
  if (AUTO_REPLY.test(subject)) return 'unknown'

  if (BOUNCE_SENDER.test(input.from ?? '')) {
    const action = input.text.match(/^\s*Action:\s*(delivered|relayed|delayed|failed|expanded)\b/im)?.[1]?.toLowerCase()
    if (action === 'delivered') return 'delivered'
    if (action === 'relayed' || action === 'expanded') return 'relayed'
    if (action === 'delayed') return 'delayed'
    if (action === 'failed') return 'failed'

    if (/^(delivered|delivery status notification \(success\))\b/i.test(subject)) return 'delivered'
    if (/^relayed\b/i.test(subject)) return 'relayed'
    if (/^(delayed|delivery status notification \(delay\))\b/i.test(subject)) return 'delayed'

    if (/has been delivered to the following recipient/i.test(input.text)) return 'delivered'
    if (/has been relayed to these recipients|no delivery notification was sent by the destination/i.test(input.text)) return 'relayed'
    if (/delivery (to .* )?(has been|is) delayed|still (trying|attempting) to deliver/i.test(input.text)) return 'delayed'
  }
  return looksLikeBounce({ from: input.from, subject }) ? 'failed' : 'unknown'
}

const SOFT_WORDS = /mailbox (is )?full|over quota|quota exceeded|temporar|try again later|deferred|too many connections|greylist/i
const ADDRESS_WORDS =
  /user unknown|unknown user|no such user|does not exist|doesn'?t exist|address not found|recipient not found|couldn'?t be found|could not be found|invalid recipient|recipient address rejected|unrouteable|no mailbox/i

function findCode(text: string): string | undefined {
  const patterns = [
    /Status:\s*([245]\.\d{1,3}\.\d{1,3})/i,
    /\b[245]\d\d[ -]+#?([245]\.\d{1,3}\.\d{1,3})\b/,
    /\bDSN:?\s*([245]\.\d{1,3}\.\d{1,3})/i,
    /\b([45]\.[0-9]{1,3}\.[0-9]{1,3})\b/,
  ]
  for (const p of patterns) {
    const m = text.match(p)
    if (m) return m[1]
  }
  return undefined
}

function findReason(text: string): string {
  const diag = text.match(/Diagnostic-Code:\s*(?:smtp;)?\s*([^\r\n]{5,300})/i)
  if (diag) return diag[1].trim().slice(0, 240)
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /wasn'?t delivered|was not delivered|could not be delivered|couldn'?t be delivered|550|552|554|451|452|user unknown|does not exist|mailbox full/i.test(l))
  return (line ?? 'The receiving mail server reported a delivery problem.').slice(0, 240)
}

export function classifyBounce(text: string): BounceInfo {
  const code = findCode(text)
  const softText = SOFT_WORDS.test(text)
  const addressText = ADDRESS_WORDS.test(text)

  let type: 'hard' | 'soft'
  if (code) {
    // 4.x.x is temporary. 5.2.2 (mailbox full) is formally permanent but really a soft problem.
    type = code.startsWith('4') || code === '5.2.2' ? 'soft' : 'hard'
  } else {
    type = softText && !addressText ? 'soft' : 'hard'
  }

  const addressFailure =
    type === 'hard' && (Boolean(code && (code.startsWith('5.1.') || code === '5.4.1')) || addressText)

  return { type, code, reason: findReason(text), addressFailure }
}

export interface BounceTargets {
  /** SMTP Message-IDs found, with angle brackets, as nodemailer stores them. */
  messageIds: string[]
  /** Our own X-Envirocare-Msg tokens, if the bounce quoted the original headers. */
  tokens: string[]
  /** Failed recipient addresses, used only as a fallback match. */
  emails: string[]
}

export function extractTargets(text: string): BounceTargets {
  const messageIds = [...new Set([...text.matchAll(/<[^<>\s@]+@[^<>\s]+>/g)].map((m) => m[0]))]
  // The token travels two ways: in our own header (quoted back in the receipt) and as the
  // SMTP envelope id we set, which delivery receipts repeat as "Original-Envelope-Id".
  const tokens = [
    ...new Set([
      ...[...text.matchAll(/X-Envirocare-Msg:\s*([A-Za-z0-9_-]{16,})/gi)].map((m) => m[1]),
      ...[...text.matchAll(/Original-Envelope-Id:\s*([A-Za-z0-9_-]{16,})/gi)].map((m) => m[1]),
    ]),
  ]

  const emails = new Set<string>()
  for (const m of text.matchAll(/Final-Recipient:\s*rfc822;\s*([^\s;<>]+@[^\s;<>]+)/gi)) emails.add(m[1].toLowerCase())
  for (const m of text.matchAll(/(?:wasn'?t delivered to|not delivered to|delivery to the following recipient[s]? failed[^\n]*\n+\s*)([^\s<>@]+@[^\s<>]+)/gi)) {
    emails.add(m[1].replace(/[.,;:)]+$/, '').toLowerCase())
  }
  // Exchange Online: "Delivery has failed to these recipients or groups:" then the address.
  for (const m of text.matchAll(/delivery has failed to these recipients or groups:\s*\n+\s*([^\s<>@]+@[^\s<>]+)/gi)) {
    emails.add(m[1].replace(/[.,;:)]+$/, '').toLowerCase())
  }
  // Success / relay receipts: "...delivered to the following recipients:" then the address.
  for (const m of text.matchAll(
    /(?:delivered to the following recipients?|relayed to these recipients or groups)[^\n]*:\s*\n+\s*(?:[^\n<(]*[<(])?([^\s<>()@]+@[^\s<>()]+)/gi,
  )) {
    emails.add(m[1].replace(/[.,;:)>]+$/, '').toLowerCase())
  }
  for (const m of text.matchAll(/Original-Recipient:\s*rfc822;\s*([^\s;<>]+@[^\s;<>]+)/gi)) emails.add(m[1].toLowerCase())
  return { messageIds, tokens, emails: [...emails] }
}
