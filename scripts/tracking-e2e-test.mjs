/**
 * End-to-end test of email tracking: send -> delivery receipt -> open -> click -> bounce ->
 * unsubscribe -> database -> reports. Uses the REAL app code and database against:
 *   - a fake SMTP server (no email leaves this computer), and
 *   - a fake Microsoft Graph mailbox, which stands in for the sending mailbox where Exchange
 *     delivers delivery receipts and bounce messages.
 *
 * Start the app on a throw-away database, with these settings (see the README, "Testing tracking"):
 *
 *   MONGODB_DB=envirocare_campaigns_test_tracking  AUTH_DISABLED=true
 *   PUBLIC_BASE_URL=https://campaigns.example.test
 *   GRAPH_TENANT_ID=t GRAPH_CLIENT_ID=c GRAPH_CLIENT_SECRET=s BOUNCE_MAILBOX=sender@envirocare.test
 *   GRAPH_LOGIN_BASE=http://127.0.0.1:3199 GRAPH_API_BASE=http://127.0.0.1:3199/v1.0
 *   npx next dev -p 3100
 *
 * then:   node --env-file=.env.local scripts/tracking-e2e-test.mjs [baseUrl]
 *
 * SAFETY: it drops the database at the end, so it refuses to run unless MONGODB_DB contains "test".
 */
import http from 'node:http'

import { MongoClient } from 'mongodb'

import { startFakeSmtp } from './fake-smtp.mjs'

const BASE = process.argv[2] ?? 'http://localhost:3100'
const SMTP_PORT = 2527
const GRAPH_PORT = 3199
const PUBLIC = 'https://campaigns.example.test'
const dbName = process.env.MONGODB_DB?.trim() || 'envirocare_campaigns'
if (!/test/i.test(dbName)) {
  console.error(`Refusing to run: MONGODB_DB is "${dbName}". Use a database whose name contains "test".`)
  process.exit(2)
}

const CLIENT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const SCANNER_UA = 'Mimecast Link Check/1.0'

let passed = 0
let failed = 0
function check(label, ok, detail = '') {
  if (ok) { passed += 1; console.log(`  PASS  ${label}`) }
  else { failed += 1; console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const api = async (path, method = 'GET', body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, ...data }
}

/** Fetch a public tracking URL (as found in the email) against the local app. */
const pub = (url, init = {}) => {
  const u = new URL(url)
  return fetch(`${BASE}${u.pathname}${u.search}`, { redirect: 'manual', ...init, headers: { 'user-agent': CLIENT_UA, ...(init.headers ?? {}) } })
}

// --- fake Microsoft Graph (the sending mailbox) -----------------------------
const mailbox = []
function startFakeGraph() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${GRAPH_PORT}`)
    const send = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)) }
    if (req.method === 'POST' && url.pathname.endsWith('/oauth2/v2.0/token')) {
      req.resume()
      return send({ access_token: 'fake-token', expires_in: 3600 })
    }
    if (req.method === 'GET' && url.pathname.includes('/messages')) {
      // Returns EVERYTHING every time, so repeated syncs prove repeats are not double counted.
      return send({ value: mailbox })
    }
    res.statusCode = 404
    send({ error: 'not found' })
  })
  return new Promise((resolve) => server.listen(GRAPH_PORT, '127.0.0.1', () => resolve(server)))
}
let graphSeq = 0
function mailboxAdd({ from, subject, body }) {
  graphSeq += 1
  mailbox.push({
    id: `m${graphSeq}`,
    subject,
    receivedDateTime: new Date().toISOString(),
    from: { emailAddress: { address: from } },
    body: { content: body },
  })
}

// --- reading the captured emails ---------------------------------------------
const unfold = (s) => s.replace(/\r\n[ \t]+/g, ' ')
function decodeQP(s) {
  return s
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
}
function htmlOf(data) {
  const i = data.search(/Content-Type: text\/html/i)
  if (i < 0) return ''
  const headEnd = data.indexOf('\r\n\r\n', i)
  const head = data.slice(i, headEnd)
  let rest = data.slice(headEnd + 4)
  const next = rest.indexOf('\r\n--')
  if (next >= 0) rest = rest.slice(0, next)
  if (/base64/i.test(head)) return Buffer.from(rest.replace(/\s+/g, ''), 'base64').toString('utf8')
  if (/quoted-printable/i.test(head)) return Buffer.from(decodeQP(rest), 'latin1').toString('utf8')
  return rest
}
function parseMail(m) {
  const headers = unfold(m.data.slice(0, m.data.indexOf('\r\n\r\n')))
  const html = htmlOf(m.data)
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&'))
  const pixel = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((x) => x[1])[0]
  return {
    to: m.to,
    headers,
    html,
    token: (headers.match(/X-Envirocare-Msg:\s*(\S+)/i) ?? [])[1],
    mailLine: m.mailLine,
    rcptLine: m.rcptLine,
    click: hrefs.find((h) => h.includes('/t/click/')),
    unsub: hrefs.find((h) => h.includes('/u/') && !h.includes('/t/click/')),
    pixel,
  }
}

const mongo = new MongoClient(process.env.MONGODB_URI ?? '')

async function main() {
  await mongo.connect()
  const db = mongo.db(dbName)
  const smtp = await startFakeSmtp(SMTP_PORT)
  const graph = await startFakeGraph()
  console.log(`\nTracking end-to-end test against ${BASE}, database "${dbName}"\n`)

  // ---- 0. Set-up: profile, contact list, campaign ------------------------------
  const prof = await api('/api/profiles', 'POST', {
    label: 'ZZ tracking test', fromName: 'Envirocare Test', fromEmail: 'sender@envirocare.test', replyTo: '',
    host: '127.0.0.1', port: SMTP_PORT, secure: false, authUser: 'sender@envirocare.test', password: 'test-password',
  })
  if (!prof.ok) throw new Error(`profile: ${JSON.stringify(prof)}`)
  const people = ['r1', 'r2', 'r3', 'r4', 'r5'].map((n) => `${n}@example.test`)
  const rows = people.map((email, i) => ({ 'Client name': `Client ${i + 1}`, Email: email }))
  const list = await api('/api/lists', 'POST', { name: 'ZZ tracking list', headers: ['Client name', 'Email'], emailColumn: 'Email', rows })
  check('contacts saved', list.ok && list.report.imported === 5, JSON.stringify(list))

  const html = '<html><body><p>Dear {{Client name}},</p><p><a href="https://www.envirocare.example/report?id=7&amp;x=1">Read the report</a></p></body></html>'
  const draft = await api('/api/campaigns', 'POST', {
    name: 'ZZ tracking campaign', step: 4, recipientCount: 5,
    state: { campaignName: 'ZZ tracking campaign', subject: 'Update for {{Client name}}', html, trackEngagement: true, listId: list.list.id, categoryIds: [] },
  })
  const campaignId = draft.campaign.id

  // ---- 1. Test email -------------------------------------------------------------
  console.log('1. Test email')
  const t = await api('/api/send/test', 'POST', {
    profileId: prof.profile.id, to: 'preview@example.test', subject: 'Update', html, values: { 'Client name': 'X' }, attachments: [],
  })
  check('test email sent', t.ok, JSON.stringify(t))
  const testMail = parseMail(smtp.state.messages[smtp.state.messages.length - 1])
  check('test email carries no tracking pixel or click links', !testMail.pixel && !testMail.click)
  const testPage = await (await pub(`${PUBLIC}/u/test-preview`)).text()
  check('test email unsubscribe link shows a harmless test page', testPage.includes('This is a test email.'))
  const testPost = await pub(`${PUBLIC}/u/test-preview/confirm`, { method: 'POST', body: new URLSearchParams({ from: 'page' }) })
  check('test link changes nothing', testPost.status === 303)

  // ---- 2. Real send -------------------------------------------------------------------
  console.log('\n2. Send the campaign')
  const before = smtp.state.messages.length
  const start = await api('/api/send/start', 'POST', {
    campaignId, profileId: prof.profile.id, campaignName: 'ZZ tracking campaign', subject: 'Update for {{Client name}}',
    html, placeholders: ['Client name'], mapping: { 'Client name': 'Client name' }, emailColumn: 'Email',
    headers: ['Client name', 'Email'], rows, ratePerMinute: 120, maxRetries: 0, trackEngagement: true, acknowledgedWarnings: true,
  })
  check('send accepted (public https base URL)', start.ok, JSON.stringify(start))
  for (let i = 0; i < 60; i += 1) {
    const c = (await api(`/api/campaigns?id=${campaignId}`)).campaign
    if (c?.status === 'sent') break
    await sleep(500)
  }
  const mails = smtp.state.messages.slice(before).map(parseMail)
  check('5 emails delivered to the (fake) mail server', mails.length === 5, String(mails.length))
  const by = Object.fromEntries(mails.map((m) => [m.to, m]))
  const r1 = by['r1@example.test']
  check('tracking links use the public https domain, not localhost', mails.every((m) => [m.click, m.unsub, m.pixel].every((u) => u?.startsWith(PUBLIC))), JSON.stringify([r1.click, r1.unsub, r1.pixel]))
  check('List-Unsubscribe header + one-click header present', /List-Unsubscribe: <https:\/\/campaigns\.example\.test\/u\/[^/]+\/confirm>/.test(r1.headers) && /List-Unsubscribe-Post: List-Unsubscribe=One-Click/.test(r1.headers), r1.headers.slice(0, 600))
  check('each recipient has a different unique token', new Set(mails.map((m) => m.token)).size === 5 && mails.every((m) => (m.token ?? '').length >= 20))
  check('delivery receipt requested (DSN NOTIFY=SUCCESS,FAILURE,DELAY)', /NOTIFY=SUCCESS,FAILURE,DELAY/.test(r1.rcptLine ?? ''), r1.rcptLine)
  check('envelope id = the recipient token (so receipts can be matched)', (r1.mailLine ?? '').includes(`ENVID=${r1.token}`), r1.mailLine)

  let stats = (await api(`/api/reports?id=${campaignId}`))
  check('Sent = 5', stats.stats.sent === 5, JSON.stringify(stats.stats))
  check('accepted by the mail server = Delivered (5 of 5, none bounced yet)', stats.stats.delivered === 5 && stats.stats.receipts === 0, JSON.stringify(stats.stats))
  check('delivery rate is 100.0% before any bounce is read', stats.rates.delivery === 1)

  // ---- 3. Delivery receipts ------------------------------------------------------
  console.log('\n3. Delivery receipts')
  const deliveredBody = (m) => `Your message has been delivered to the following recipients:\n\n${m.to}\n\nSubject: Update\nX-Envirocare-Msg: ${m.token}\n`
  mailboxAdd({ from: 'postmaster@envirocare.test', subject: 'Delivered: Update for Client 1', body: deliveredBody(by['r1@example.test']) })
  mailboxAdd({ from: 'postmaster@envirocare.test', subject: 'Delivered: Update for Client 2', body: deliveredBody(by['r2@example.test']) })
  mailboxAdd({
    from: 'postmaster@envirocare.test', subject: 'Relayed: Update for Client 5',
    body: `Your message has been relayed to these recipients or groups, but no delivery notification was sent by the destination server:\n\nr5@example.test\n\nX-Envirocare-Msg: ${by['r5@example.test'].token}\n`,
  })
  mailboxAdd({ from: 'someone@gmail.com', subject: 'Delivered: not a real receipt', body: deliveredBody(by['r4@example.test']) })
  let sync = await api('/api/bounces', 'POST')
  check('two delivery receipts recorded', sync.ok && sync.result.deliveryReceipts === 2, JSON.stringify(sync))
  check('"relayed" noted, a person writing "Delivered:" ignored', sync.result.relayed === 1)
  sync = await api('/api/bounces', 'POST')
  check('syncing the same mailbox again changes nothing (no double count)', sync.ok && sync.result.deliveryReceipts === 0 && sync.result.newBounces === 0, JSON.stringify(sync.result))
  stats = await api(`/api/reports?id=${campaignId}`)
  check('receipts do not change Delivered (still 5); 2 now have a receipt', stats.stats.delivered === 5 && stats.stats.receipts === 2 && stats.stats.unconfirmed === 3, JSON.stringify(stats.stats))
  check('relayed is shown separately', stats.stats.relayed === 1)
  const r2doc = await db.collection('messages').findOne({ token: by['r2@example.test'].token })
  check('deliveredAt stored with a timestamp', r2doc.deliveredAt instanceof Date)
  check('delivery event stored against the campaign and recipient', (await db.collection('events').countDocuments({ campaignId, token: r2doc.token, type: 'delivered' })) === 1)

  // ---- 4. Opens ------------------------------------------------------------------------------
  console.log('\n4. Opens')
  const t1 = r1.token
  let res = await pub(r1.pixel)
  check('pixel answers with an image', res.status === 200 && res.headers.get('content-type') === 'image/gif')
  let doc = await db.collection('messages').findOne({ token: t1 })
  check('open recorded with first-open timestamp', doc.openCount === 1 && doc.firstOpenAt instanceof Date && doc.lastOpenAt instanceof Date)
  await pub(r1.pixel)
  doc = await db.collection('messages').findOne({ token: t1 })
  check('a repeat within seconds is not counted twice', doc.openCount === 1, String(doc.openCount))
  await pub(r1.pixel, { headers: { 'user-agent': SCANNER_UA } })
  doc = await db.collection('messages').findOne({ token: t1 })
  check('a mail scanner is logged but not counted as an open', doc.openCount === 1 && (await db.collection('events').countDocuments({ token: t1, type: 'open', bot: true })) === 1)
  res = await pub(`${PUBLIC}/t/open/not-a-real-token-0123456789.gif`)
  check('unknown token still gets an image (no broken picture in the email)', res.status === 200)
  await sleep(5300)
  await pub(r1.pixel)
  doc = await db.collection('messages').findOne({ token: t1 })
  check('a later open adds to total opens, unique stays 1 person', doc.openCount === 2)

  // ---- 5. Clicks --------------------------------------------------------------------------------
  console.log('\n5. Clicks')
  res = await pub(r1.click)
  check('click redirects to the real destination', res.status === 302 && res.headers.get('location') === 'https://www.envirocare.example/report?id=7&x=1', res.headers.get('location'))
  doc = await db.collection('messages').findOne({ token: t1 })
  check('click recorded with timestamp', doc.clickCount === 1 && doc.firstClickAt instanceof Date)
  const ev = await db.collection('events').findOne({ token: t1, type: 'click', bot: { $ne: true } })
  check('click event stores the URL, campaign and time', ev?.url === 'https://www.envirocare.example/report?id=7&x=1' && ev.campaignId === campaignId && ev.at instanceof Date)
  res = await pub(r1.click, { headers: { 'user-agent': SCANNER_UA } })
  doc = await db.collection('messages').findOne({ token: t1 })
  check('a scanner following the link is redirected but not counted', res.status === 302 && doc.clickCount === 1)
  const tampered = r1.click.replace(/u=[^&]+/, 'u=' + Buffer.from('https://evil.example/').toString('base64url'))
  res = await pub(tampered)
  check('tampered link refused (no open redirect)', res.status === 400)

  // ---- 6. Bounces --------------------------------------------------------------------------------
  console.log('\n6. Bounces')
  const r3 = by['r3@example.test'], r4 = by['r4@example.test']
  mailboxAdd({
    from: 'postmaster@outlook.com', subject: 'Undeliverable: Update for Client 3',
    body: `Delivery has failed to these recipients or groups:\n\nr3@example.test\nThe email address you entered couldn't be found.\n\nDiagnostic information for administrators:\nRemote server returned '550 5.1.10 RESOLVER.ADR.RecipientNotFound'\n\nOriginal message headers:\nX-Envirocare-Msg: ${r3.token}\n`,
  })
  mailboxAdd({
    from: 'mailer-daemon@example.test', subject: 'Delivery Status Notification (Failure)',
    body: `Final-Recipient: rfc822; r4@example.test\nAction: failed\nStatus: 4.2.2\nDiagnostic-Code: smtp; 452 4.2.2 mailbox full\nOriginal-Envelope-Id: ${r4.token}\n`,
  })
  sync = await api('/api/bounces', 'POST')
  check('hard + soft bounce recorded', sync.ok && sync.result.newBounces === 2, JSON.stringify(sync.result))
  const b3 = await db.collection('messages').findOne({ token: r3.token })
  const b4 = await db.collection('messages').findOne({ token: r4.token })
  check('hard bounce: type, code, timestamp', b3.bounce?.type === 'hard' && b3.bounce.code === '5.1.10' && b3.bounce.at instanceof Date, JSON.stringify(b3.bounce))
  check('soft bounce (mailbox full) matched via the envelope id', b4.bounce?.type === 'soft' && b4.bounce.code === '4.2.2', JSON.stringify(b4.bounce))
  check('address that does not exist added to do-not-send; soft bounce is not', !!(await db.collection('suppression').findOne({ email: 'r3@example.test' })) && !(await db.collection('suppression').findOne({ email: 'r4@example.test' })))
  sync = await api('/api/bounces', 'POST')
  check('bounces are not double counted on the next sync', sync.result.newBounces === 0)
  check('one bounce event per message', (await db.collection('events').countDocuments({ campaignId, type: 'bounce' })) === 2)

  // ---- 7. Unsubscribe ------------------------------------------------------------------------------
  console.log('\n7. Unsubscribe')
  const unsubToken1 = r1.token
  const confirmUrl = `${PUBLIC}/u/${unsubToken1}/confirm`
  res = await pub(confirmUrl)
  check('a scanner GET of the header URL only redirects to the page', res.status === 303 && res.headers.get('location').endsWith(`/u/${unsubToken1}`), res.headers.get('location'))
  res = await pub(r1.unsub)
  const pageHtml = await res.text()
  doc = await db.collection('messages').findOne({ token: unsubToken1 })
  check('opening the page does not unsubscribe anyone', !doc.unsubscribedAt && pageHtml.includes('Yes, unsubscribe me'))
  // `next dev` embeds debug copies of server-side values inside <script> tags; a production build
  // does not (checked separately against `next start`), so only the visible markup is judged here.
  const visible = pageHtml.replace(/<script[\s\S]*?<\/script>/g, '')
  check('page shows a MASKED address only', visible.includes('r**@example.test') && !visible.includes('r1@example.test'))
  res = await pub(confirmUrl, { method: 'POST' })
  doc = await db.collection('messages').findOne({ token: unsubToken1 })
  check('a bare POST (scanner) is refused and changes nothing', res.status === 400 && !doc.unsubscribedAt, String(res.status))
  res = await pub(`${PUBLIC}/u/${unsubToken1}?done=1`)
  check('?done=1 alone does NOT show "unsubscribed"', !(await res.text()).includes('You are unsubscribed.'))

  res = await pub(confirmUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })
  check('mail-client one-click POST unsubscribes', res.status === 200 && (await res.text()).includes('Unsubscribed'))
  doc = await db.collection('messages').findOne({ token: unsubToken1 })
  check('unsubscribe stored with timestamp and source', doc.unsubscribedAt instanceof Date && doc.unsubscribeSource === 'one-click')
  check('address added to do-not-send', !!(await db.collection('suppression').findOne({ email: 'r1@example.test' })))
  const contact = await db.collection('contacts').findOne({ email: 'r1@example.test' })
  check('contact subscription status updated in MongoDB', contact.subscriptionStatus === 'unsubscribed' && typeof contact.unsubscribedAt === 'string')
  res = await pub(confirmUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })
  check('repeating it is harmless', res.status === 200)
  check('only one unsubscribe event for the message', (await db.collection('events').countDocuments({ token: unsubToken1, type: 'unsubscribe' })) === 1)
  pageHtmlAfter: {
    const h = await (await pub(r1.unsub)).text()
    check('page now says "already unsubscribed"', h.includes('You are already unsubscribed.') && h.includes('r**@example.test'))
  }

  // the confirm-button flow (r5)
  const r5 = by['r5@example.test']
  res = await pub(r5.unsub.replace(/\/u\/([^/?]+).*/, '/u/$1/confirm'), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'from=page' })
  check('confirm button redirects to the page', res.status === 303 && res.headers.get('location').includes('?done=1'), res.headers.get('location'))
  const doneHtml = await (await pub(r5.unsub.split('?')[0] + '?done=1')).text()
  check('success page: heading, apology, masked email, no more marketing emails', doneHtml.includes('You are unsubscribed.') && doneHtml.includes('We&#x27;re sorry to see you go.') || doneHtml.includes("We're sorry to see you go."))
  check('success page shows masked email and the no-more-emails message', doneHtml.includes('r**@example.test') && doneHtml.includes('no longer receive marketing emails from Envirocare Labs'))
  check('page is branded Envirocare Labs', doneHtml.includes('Envirocare') && doneHtml.includes('Labs'))

  // invalid / expired
  let inv = await (await pub(`${PUBLIC}/u/short`)).text()
  check('invalid link (bad shape) shows the invalid/expired page', inv.includes('invalid or has expired'))
  inv = await (await pub(`${PUBLIC}/u/AAAAAAAAAAAAAAAAAAAAAA`)).text()
  check('unknown token shows the invalid/expired page', inv.includes('invalid or has expired'))
  const r2 = by['r2@example.test']
  await db.collection('messages').updateOne({ token: r2.token }, { $set: { createdAt: new Date(Date.now() - 400 * 86_400_000) } })
  inv = await (await pub(r2.unsub)).text()
  check('expired link (older than 365 days) shows the invalid/expired page', inv.includes('invalid or has expired') && !inv.includes('Yes, unsubscribe me'))
  res = await pub(`${PUBLIC}/u/${r2.token}/confirm`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })
  doc = await db.collection('messages').findOne({ token: r2.token })
  check('an expired link cannot unsubscribe', res.status === 404 && !doc.unsubscribedAt, String(res.status))
  await db.collection('messages').updateOne({ token: r2.token }, { $set: { createdAt: new Date() } })

  // future campaigns
  const v = await api('/api/validate', 'POST', {
    html, subject: 'x', placeholders: ['Client name'], mapping: { 'Client name': 'Client name' }, emailColumn: 'Email', rows, allowDuplicates: false,
  })
  check('future campaigns exclude unsubscribed + bounced addresses (r1, r3, r5)', v.summary.suppressed === 3 && v.summary.sendable === 2, JSON.stringify(v.summary))
  const cat = await api('/api/categories')
  check('category recipients skip them too (nothing tagged here, so just confirm endpoint works)', cat.ok)

  // ---- 8. Reports ---------------------------------------------------------------------------------------
  console.log('\n8. Reports')
  const rep = await api(`/api/reports?id=${campaignId}`)
  const s = rep.stats
  check('Total Sent 5', s.sent === 5)
  check('Delivered 3 (5 accepted minus 2 bounced)', s.delivered === 3, JSON.stringify(s))
  check('Opened 1 unique, 2 total', s.opened === 1 && s.totalOpens === 2, JSON.stringify(s))
  check('Clicked 1 unique, 1 total', s.clicked === 1 && s.totalClicks === 1)
  check('Bounced 2 (1 hard, 1 soft)', s.bounced === 2 && s.hardBounced === 1 && s.softBounced === 1)
  check('Unsubscribed 2 (r1, r5)', s.unsubscribed === 2)
  check('rates = counts / sent', rep.rates.delivery === 0.6 && rep.rates.open === 0.2 && rep.rates.click === 0.2 && rep.rates.bounce === 0.4 && rep.rates.unsubscribe === 0.4, JSON.stringify(rep.rates))
  check('scanner hits reported separately (1 open, 1 click)', rep.ignored.opens === 1 && rep.ignored.clicks === 1, JSON.stringify(rep.ignored))
  check('top links lists the clicked URL', rep.topLinks[0]?.url === 'https://www.envirocare.example/report?id=7&x=1' && rep.topLinks[0].clicks === 1)
  const rec = await api(`/api/reports/recipients?campaignId=${campaignId}&status=delivered&pageSize=50`)
  check('Delivered filter lists the accepted, non-bounced recipients (r1, r2, r5)', rec.total === 3, String(rec.total))
  const unc = await api(`/api/reports/recipients?campaignId=${campaignId}&status=unconfirmed&pageSize=50`)
  check('No-receipt-yet filter lists r5 only (r1 opened, r2 has a receipt)', unc.total === 1 && unc.recipients[0].email === 'r5@example.test', JSON.stringify(unc.recipients?.map((x) => x.email)))
  check('report knows tracking is on and counts 1 clickable link (unsubscribe not counted)', rep.trackingOn === true && rep.clickableLinks === 1, JSON.stringify([rep.trackingOn, rep.clickableLinks]))
  const lst = await api('/api/reports')
  check('Reports list carries trackingOn and clickableLinks per campaign', lst.campaigns.every((x) => typeof x.trackingOn === 'boolean' && typeof x.clickableLinks === 'number'))
  const row = lst.campaigns.find((c) => c.id === campaignId)
  check('Reports list matches the campaign report', row.stats.delivered === 3 && row.rates.unsubscribe === 0.4 && lst.bounceConfigured === true)

  // ---- 9. Database -----------------------------------------------------------------------------------------
  console.log('\n9. Database')
  const evs = await db.collection('events').find({ campaignId }).toArray()
  const byType = (t) => evs.filter((e) => e.type === t && !e.bot).length
  check('every event is stored once, with campaign, recipient token and timestamp', byType('delivered') === 2 && byType('open') === 2 && byType('click') === 1 && byType('bounce') === 2 && byType('unsubscribe') === 2 && evs.every((e) => e.campaignId === campaignId && e.token && e.at instanceof Date), JSON.stringify(evs.map((e) => e.type)))
  const tokens = new Set((await db.collection('messages').find({ campaignId }).toArray()).map((m) => m.token))
  check('every event belongs to a real recipient of this campaign', evs.every((e) => tokens.has(e.token)))
  let dup = null
  try { await db.collection('events').insertOne({ campaignId, token: unsubToken1, type: 'unsubscribe', at: new Date() }) } catch (e) { dup = e }
  check('the database itself rejects a duplicate one-off event', dup?.code === 11000, dup?.message)
  check('campaign and contact data preserved', (await db.collection('contacts').countDocuments({ listId: list.list.id })) === 5 && !!(await db.collection('campaigns').findOne({ id: campaignId })))

  await smtp.close()
  graph.close()
}

try {
  await main()
} catch (err) {
  failed += 1
  console.log(`  FAIL  unexpected error — ${err instanceof Error ? err.stack : err}`)
} finally {
  if (process.env.KEEP_TEST_DB !== '1') await mongo.db(dbName).dropDatabase().catch(() => {})
  await mongo.close()
}

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed === 0 ? 0 : 1)
