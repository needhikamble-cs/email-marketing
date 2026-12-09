import { classifyBounce, classifyDsn, extractTargets } from './bounceParse'
import { col } from './db'
import { findByMessageIds, findByTokens, findRecentByEmail, setBounce, setDelivered, setRelayed, type MessageDoc } from './messages'
import { addSuppression } from './suppression'

/**
 * Bounce and delivery-receipt detection by reading the sending mailbox through Microsoft Graph.
 *
 * Every campaign email asks the mail system for delivery-status notifications (DSN: success,
 * failure and delay). They arrive in the sending mailbox. A failure is a bounce. A success
 * receipt is the ONLY thing (besides an open or click) that makes a message "Delivered".
 * Whether a receipt arrives is up to the mail system: Exchange Online may not send one for
 * every external recipient, and those messages simply stay "Accepted".
 *
 * SETUP (IT does this once, in Microsoft Entra ID):
 *   1. Use an app registration (the login one is fine) and add the API permission
 *      Microsoft Graph > Application permissions > Mail.Read, then grant admin consent.
 *   2. Put its ids in env: GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET, and
 *      BOUNCE_MAILBOX (the sending mailbox, e.g. updates@envirocare.co.in).
 *   3. Strongly recommended: limit the app to that one mailbox with an Exchange
 *      Application Access Policy, because Mail.Read (application) otherwise reads every mailbox.
 *
 * This is best-effort. A bounce is only counted when it can be matched to a message
 * we sent (by our header token or the quoted Message-ID, or, as a fallback, by the
 * failed address plus a recent send).
 */

export interface GraphConfig {
  tenant: string
  clientId: string
  secret: string
  mailbox: string
}

export function graphConfig(): GraphConfig | null {
  const c = {
    tenant: process.env.GRAPH_TENANT_ID?.trim() ?? '',
    clientId: process.env.GRAPH_CLIENT_ID?.trim() ?? '',
    secret: process.env.GRAPH_CLIENT_SECRET?.trim() ?? '',
    mailbox: process.env.BOUNCE_MAILBOX?.trim() ?? '',
  }
  return c.tenant && c.clientId && c.secret && c.mailbox ? c : null
}

export const isBounceConfigured = () => graphConfig() !== null

export interface SyncResult {
  checked: number
  bounceEmails: number
  newBounces: number
  unmatched: number
  suppressed: number
  /** New "delivered" receipts recorded. */
  deliveryReceipts?: number
  /** New "relayed" notices recorded (not counted as delivered). */
  relayed?: number
}

interface BounceState {
  _id: 'graph'
  lastSyncAt?: Date
  lastResult?: SyncResult
  lastError?: string
  lastErrorAt?: Date
}

const state = () => col<BounceState>('bounce_state')

export async function getBounceStatus() {
  const cfg = graphConfig()
  const s = await (await state()).findOne({ _id: 'graph' })
  return {
    configured: Boolean(cfg),
    mailbox: cfg ? cfg.mailbox.replace(/^(.).*(@.*)$/, '$1***$2') : '',
    lastSyncAt: s?.lastSyncAt?.toISOString(),
    lastResult: s?.lastResult,
    lastError: s?.lastError,
    lastErrorAt: s?.lastErrorAt?.toISOString(),
    autoSuppress: process.env.BOUNCE_AUTO_SUPPRESS !== 'false',
  }
}

// --- Graph access ----------------------------------------------------------

/** Overridable for tests only (a fake Graph server). Real use never sets these. */
const loginBase = () => (process.env.GRAPH_LOGIN_BASE?.trim() || 'https://login.microsoftonline.com').replace(/\/+$/, '')
const apiBase = () => (process.env.GRAPH_API_BASE?.trim() || 'https://graph.microsoft.com/v1.0').replace(/\/+$/, '')

let tokenCache: { token: string; expires: number } | null = null

async function accessToken(cfg: GraphConfig): Promise<string> {
  if (tokenCache && tokenCache.expires > Date.now() + 60_000) return tokenCache.token
  const res = await fetch(`${loginBase()}/${encodeURIComponent(cfg.tenant)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.secret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  })
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Microsoft sign-in for the bounce reader failed: ${data.error_description?.split('\r')[0] ?? res.status}. ` +
        'Check GRAPH_TENANT_ID, GRAPH_CLIENT_ID and GRAPH_CLIENT_SECRET.',
    )
  }
  tokenCache = { token: data.access_token, expires: Date.now() + (data.expires_in ?? 3000) * 1000 }
  return data.access_token
}

interface GraphMessage {
  id: string
  subject?: string
  receivedDateTime: string
  from?: { emailAddress?: { address?: string } }
  body?: { content?: string }
}

async function* fetchMessages(cfg: GraphConfig, since: Date): AsyncGenerator<GraphMessage> {
  const token = await accessToken(cfg)
  const first = new URL(`${apiBase()}/users/${encodeURIComponent(cfg.mailbox)}/messages`)
  first.searchParams.set('$filter', `receivedDateTime ge ${since.toISOString()}`)
  first.searchParams.set('$select', 'id,subject,from,receivedDateTime,body')
  first.searchParams.set('$orderby', 'receivedDateTime desc')
  first.searchParams.set('$top', '50')

  let url: string | undefined = first.toString()
  for (let page = 0; url && page < 20; page += 1) {
    const res: Response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="text"' },
    })
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        tokenCache = null
        throw new Error(
          `Microsoft refused access to the mailbox (${res.status}). IT must grant the app the Graph ` +
            '"Mail.Read" application permission with admin consent, and allow it to read ' +
            `${cfg.mailbox}.`,
        )
      }
      throw new Error(`Reading the mailbox failed (HTTP ${res.status}).`)
    }
    const data = (await res.json()) as { value: GraphMessage[]; '@odata.nextLink'?: string }
    for (const m of data.value) yield m
    url = data['@odata.nextLink']
  }
}

// --- Sync ------------------------------------------------------------------

const g = globalThis as unknown as { __envirocareBounceSync?: Promise<SyncResult> }

/** Runs one bounce check. Calls made while one is running share its result. */
export function syncBounces(): Promise<SyncResult> {
  if (g.__envirocareBounceSync) return g.__envirocareBounceSync
  const run = doSync().finally(() => {
    g.__envirocareBounceSync = undefined
  })
  g.__envirocareBounceSync = run
  return run
}

async function doSync(): Promise<SyncResult> {
  const cfg = graphConfig()
  if (!cfg) throw new Error('Bounce reading is not set up. See the README, section "Bounces".')

  const stateColl = await state()
  const prev = await stateColl.findOne({ _id: 'graph' })
  const lookbackDays = Math.max(1, Number(process.env.BOUNCE_LOOKBACK_DAYS) || 7)
  const startedAt = new Date()
  // Overlap by 15 minutes so a message that arrived mid-sync is not missed; already-bounced
  // messages are ignored, so overlap cannot double count.
  const since = prev?.lastSyncAt
    ? new Date(prev.lastSyncAt.getTime() - 15 * 60_000)
    : new Date(startedAt.getTime() - lookbackDays * 86_400_000)

  const result: SyncResult = { checked: 0, bounceEmails: 0, newBounces: 0, unmatched: 0, suppressed: 0, deliveryReceipts: 0, relayed: 0 }
  const autoSuppress = process.env.BOUNCE_AUTO_SUPPRESS !== 'false'
  const fallbackSince = new Date(startedAt.getTime() - lookbackDays * 86_400_000)

  try {
    for await (const mail of fetchMessages(cfg, since)) {
      result.checked += 1
      const from = mail.from?.emailAddress?.address ?? ''
      const text = `${mail.subject ?? ''}\n${mail.body?.content ?? ''}`
      const kind = classifyDsn({ from, subject: mail.subject, text })
      if (kind === 'unknown' || kind === 'delayed') continue
      if (kind === 'failed') result.bounceEmails += 1
      const targets = extractTargets(text)

      const matched = new Map<string, MessageDoc>()
      for (const m of await findByTokens(targets.tokens)) matched.set(m.token, m)
      for (const m of await findByMessageIds(targets.messageIds)) matched.set(m.token, m)
      if (matched.size === 0) {
        for (const email of targets.emails) {
          const m = await findRecentByEmail(email, fallbackSince)
          if (m) matched.set(m.token, m)
        }
      }
      if (matched.size === 0) {
        if (kind === 'failed') result.unmatched += 1
        continue
      }

      // A delivery receipt: the mail system confirms the message reached the mailbox.
      if (kind === 'delivered' || kind === 'relayed') {
        const at = new Date(mail.receivedDateTime)
        for (const m of matched.values()) {
          if (kind === 'delivered') {
            if (await setDelivered(m.token, at)) result.deliveryReceipts = (result.deliveryReceipts ?? 0) + 1
          } else if (await setRelayed(m.token, at)) {
            result.relayed = (result.relayed ?? 0) + 1
          }
        }
        continue
      }

      const info = classifyBounce(text)
      for (const m of matched.values()) {
        const suppress = autoSuppress && info.addressFailure
        const isNew = await setBounce(m.token, {
          type: info.type,
          code: info.code,
          reason: info.reason,
          at: new Date(mail.receivedDateTime),
          suppressed: suppress,
        })
        if (!isNew) continue
        result.newBounces += 1
        // Only when the ADDRESS itself is bad (does not exist). Blocks, full mailboxes and
        // spam rejections do not suppress, so one false reading cannot silence a good client.
        if (suppress) {
          const added = await addSuppression(
            [m.email],
            `Hard bounce${info.code ? ` ${info.code}` : ''} from campaign "${m.campaignName}"`,
          )
          result.suppressed += added
        }
      }
    }
    await stateColl.updateOne(
      { _id: 'graph' },
      { $set: { lastSyncAt: startedAt, lastResult: result }, $unset: { lastError: '', lastErrorAt: '' } },
      { upsert: true },
    )
    return result
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bounce check failed.'
    await stateColl.updateOne(
      { _id: 'graph' },
      { $set: { lastError: message, lastErrorAt: new Date() } },
      { upsert: true },
    )
    throw err
  }
}
