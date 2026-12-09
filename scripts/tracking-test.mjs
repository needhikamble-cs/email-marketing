/**
 * Offline tests for tracking HTML, report statuses and bounce parsing.
 * No server, no database.   npm run test:tracking
 */
process.env.APP_SECRET = 'test-secret-test-secret-1234'
process.env.PUBLIC_BASE_URL = 'https://mail.example.com/'

import {
  defaultUnsubscribeFooter, injectFooter, injectPixel, rewriteLinks, usesUnsubscribePlaceholder,
} from '../src/lib/trackingHtml.ts'
import { baseUrlProblem, decodeUrl, encodeUrl, localLinksAllowed, localLinksOutsiders, publicBaseUrl, sendBlockProblem, signUrl, verifyUrl } from '../src/lib/trackingSign.ts'
import { filterQuery, flags, primaryStatus } from '../src/lib/reportStatus.ts'
import { formatRate, rates } from '../src/lib/reportRates.ts'
import { isLikelyScanner } from '../src/lib/trackingBots.ts'
import { classifyBounce, classifyDsn, extractTargets, looksLikeBounce } from '../src/lib/bounceParse.ts'

let passed = 0
let failed = 0
function check(label, ok, detail = '') {
  if (ok) { passed += 1; console.log(`  PASS  ${label}`) }
  else { failed += 1; console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`) }
}

console.log('\n1. Click rewriting')
const html = '<body><a href="https://a.com/x?y=1&amp;z=2">A</a> <a href="mailto:a@b.com">M</a> <a href="#top">T</a> <a href="tel:123">P</a> <a href=\'http://b.com\'>B</a> <a href="https://mail.example.com/u/tok">U</a></body>'
const seen = []
const out = rewriteLinks(html, (u) => { seen.push(u); return u.includes('/u/') ? null : `https://mail.example.com/t/click/T?u=${encodeUrl(u)}&s=SIG` })
check('http(s) links are rewritten', out.includes('/t/click/T?u='))
check('real URL decoded from &amp; before tracking', seen[0] === 'https://a.com/x?y=1&z=2', seen[0])
check('mailto, tel and #anchors untouched', out.includes('href="mailto:a@b.com"') && out.includes('href="#top"') && out.includes('href="tel:123"'))
check('single-quoted link rewritten', seen.includes('http://b.com'))
check('unsubscribe link left alone when make() returns null', out.includes('href="https://mail.example.com/u/tok"'))
check('rewritten URL is attribute-safe (& escaped)', out.includes('&amp;s=SIG') && !out.includes('&s=SIG"'))

console.log('\n2. Pixel and footer')
const px = injectPixel('<html><body>Hi</body></html>', 'https://mail.example.com/t/open/T.gif')
check('pixel goes inside the body', /Hi<img [^>]*t\/open\/T\.gif[^>]*><\/body>/.test(px))
check('pixel appended when there is no </body>', injectPixel('<p>x</p>', 'https://m/t').endsWith('>'))
const ft = injectFooter('<body>x</body>', defaultUnsubscribeFooter('https://mail.example.com/u/T'))
check('footer carries the unsubscribe link', ft.includes('href="https://mail.example.com/u/T"') && /Unsubscribe/.test(ft))
check('reserved placeholder detected', usesUnsubscribePlaceholder('<a href="{{ Unsubscribe URL }}">x</a>') && usesUnsubscribePlaceholder('{{unsubscribe_link}}'))
check('normal placeholder is not reserved', !usesUnsubscribePlaceholder('{{Client name}}'))

console.log('\n3. Signed click links')
const sig = signUrl('TOK', 'https://a.com/x')
check('valid signature verifies', verifyUrl('TOK', 'https://a.com/x', sig))
check('changed URL fails (no open redirect)', !verifyUrl('TOK', 'https://evil.com/x', sig))
check('changed token fails', !verifyUrl('OTHER', 'https://a.com/x', sig))
check('garbage signature fails', !verifyUrl('TOK', 'https://a.com/x', 'x'))
check('url round-trips through base64url', decodeUrl(encodeUrl('https://a.com/é?q=1&r=2')) === 'https://a.com/é?q=1&r=2')
check('base URL trailing slash removed', publicBaseUrl() === 'https://mail.example.com')
check('https public URL has no problem', baseUrlProblem() === '')
process.env.PUBLIC_BASE_URL = 'http://localhost:3100'
check('localhost flagged', baseUrlProblem() === 'local')
process.env.PUBLIC_BASE_URL = 'http://mail.example.com'
check('plain http flagged', baseUrlProblem() === 'insecure')
process.env.PUBLIC_BASE_URL = ''
check('missing flagged', baseUrlProblem() === 'missing')

console.log('\n3b. Development mode (ALLOW_LOCAL_BASE_URL)')
delete process.env.ALLOW_LOCAL_BASE_URL
process.env.PUBLIC_BASE_URL = 'http://localhost:3000'
check('localhost blocks real sends by default', sendBlockProblem() === 'local' && !localLinksAllowed())
process.env.ALLOW_LOCAL_BASE_URL = 'true'
check('the override lifts the block for localhost', sendBlockProblem() === '' && localLinksAllowed())
process.env.PUBLIC_BASE_URL = 'http://192.168.1.20:3000'
check('the override also covers a private http address', sendBlockProblem() === '' && localLinksAllowed())
process.env.PUBLIC_BASE_URL = ''
check('the override never lifts the block when the address is missing', sendBlockProblem() === 'missing' && !localLinksAllowed())
process.env.PUBLIC_BASE_URL = 'https://mail.example.com'
check('a public https address is not "development mode"', sendBlockProblem() === '' && !localLinksAllowed())
check('only the sender domain may be mailed in development mode', JSON.stringify(localLinksOutsiders('Me@Envirocare.co.in', ['a@envirocare.co.in', 'B@ENVIROCARE.CO.IN', 'client@gmail.com', 'x@envirocare.co.in.evil.com'])) === JSON.stringify(['client@gmail.com', 'x@envirocare.co.in.evil.com']))
check('no sender address = everyone counts as outside', localLinksOutsiders('', ['a@b.c']).length === 1)
delete process.env.ALLOW_LOCAL_BASE_URL
process.env.PUBLIC_BASE_URL = ''

console.log('\n4. Report statuses (Delivered = accepted by the mail server and not bounced)')
const fresh = { status: 'sent', sentAt: '2026-12-07T11:30:00Z', openCount: 0, clickCount: 0 }
const old = { ...fresh, sentAt: '2026-01-01T08:00:00Z' }
check('accepted and not bounced = Delivered, with no receipt yet', primaryStatus(old) === 'delivered' && flags(old).delivered && flags(old).unconfirmed && !flags(old).receipt)
check('a failed, skipped or pending message is never Delivered', !flags({ status: 'failed' }).delivered && !flags({ status: 'skipped' }).delivered && !flags({ status: 'pending' }).delivered)
check('a delivery receipt is recorded as extra proof', primaryStatus({ ...fresh, deliveredAt: '2026-12-07T11:31:00Z' }) === 'delivered' && flags({ ...fresh, deliveredAt: '2026-12-07T11:31:00Z' }).receipt && !flags({ ...fresh, deliveredAt: '2026-12-07T11:31:00Z' }).unconfirmed)
check('opened counts as delivered', flags({ ...fresh, openCount: 1 }).delivered && !flags({ ...fresh, openCount: 1 }).unconfirmed)
check('a click implies opened', flags({ ...fresh, clickCount: 1 }).opened && primaryStatus({ ...fresh, clickCount: 1 }) === 'clicked')
check('a later bounce takes it out of Delivered, even with a receipt or an open', !flags({ ...fresh, deliveredAt: 'x', bounce: { type: 'hard' } }).delivered && !flags({ ...fresh, openCount: 2, bounce: { type: 'soft' } }).delivered)
check('hard and soft bounce labelled', primaryStatus({ ...old, bounce: { type: 'hard' } }) === 'bounced-hard' && primaryStatus({ ...old, bounce: { type: 'soft' } }) === 'bounced-soft')
check('unsubscribed outranks everything', primaryStatus({ ...old, openCount: 3, unsubscribedAt: '2026-12-07T09:00:00Z' }) === 'unsubscribed')
check('unopened = accepted, no bounce, no open', flags(old).unopened && !flags({ ...old, openCount: 1 }).unopened)
check('failed and skipped keep their own status', primaryStatus({ status: 'failed' }) === 'failed' && primaryStatus({ status: 'skipped' }) === 'skipped')
const dq = filterQuery('delivered')
check('delivered query = accepted and no bounce (no time rule)', dq.status === 'sent' && dq.bounce.$exists === false && !dq.$or && !JSON.stringify(dq).includes('sentAt'))
check('unconfirmed query mirrors the rule', filterQuery('unconfirmed').deliveredAt.$exists === false)
check('unopened query', filterQuery('unopened').openCount === 0)

console.log('\n4b. Rates (unique recipients, out of Sent)')
check('1 of 4 = 25.0%', formatRate(rates({ sent: 4, delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 1 }).unsubscribe) === '25.0%')
check('nothing sent gives a dash, not 0% or NaN', formatRate(rates({ sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 }).open) === '—')
const rr = rates({ sent: 8, delivered: 6, opened: 3, clicked: 1, bounced: 2, unsubscribed: 0 })
check('each rate uses Sent as the denominator', rr.delivery === 0.75 && rr.open === 0.375 && rr.click === 0.125 && rr.bounce === 0.25 && rr.unsubscribe === 0)

console.log('\n4c. Scanners are not people')
check('no User-Agent = machine', isLikelyScanner('') && isLikelyScanner(undefined))
check('crawlers and scanners recognised', ['Googlebot/2.1', 'python-requests/2.31', 'curl/8.0', 'Mimecast Link Check', 'BingPreview/1.0b', 'Barracuda Sentinel'].every(isLikelyScanner))
check('real mail clients are not flagged', ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36', 'Microsoft Office/16.0 (Windows NT 10.0; Microsoft Outlook 16.0.1)', 'Mozilla/5.0 (via ggpht.com GoogleImageProxy)'].every((u) => !isLikelyScanner(u)))

console.log('\n5. Bounce parsing')
const exo = `Delivery has failed to these recipients or groups:
nobody@client.example
The email address you entered couldn't be found. Check the recipient's email address and try to resend the message.
Diagnostic information for administrators:
Generating server: example.prod.outlook.com
nobody@client.example
Remote Server returned '550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient not found by SMTP address lookup'
Original message headers:
Message-ID: <abc123-def@envirocare.co.in>
X-Envirocare-Msg: Zk3_pQ9aBcDeFgHiJkLmNo`
check('Exchange NDR recognised by sender/subject', looksLikeBounce({ from: 'postmaster@outlook.com', subject: 'Undeliverable: Your update' }))
const b1 = classifyBounce(exo)
check('5.1.10 = hard + address failure', b1.type === 'hard' && b1.code === '5.1.10' && b1.addressFailure, JSON.stringify(b1))
const t1 = extractTargets(exo)
check('Message-ID extracted', t1.messageIds.includes('<abc123-def@envirocare.co.in>'))
check('our token extracted from quoted headers', t1.tokens[0] === 'Zk3_pQ9aBcDeFgHiJkLmNo')
check('failed address extracted', t1.emails.includes('nobody@client.example'), JSON.stringify(t1.emails))

const gmail = `Delivery Status Notification (Failure)
Final-Recipient: rfc822; gone@client.example
Action: failed
Status: 5.1.1
Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does not exist.`
const b2 = classifyBounce(gmail)
check('Gmail-style DSN: hard, 5.1.1, reason from Diagnostic-Code', b2.type === 'hard' && b2.code === '5.1.1' && /does not exist/.test(b2.reason), JSON.stringify(b2))
check('Final-Recipient address extracted', extractTargets(gmail).emails.includes('gone@client.example'))

const full = `Final-Recipient: rfc822; boss@client.example
Action: delayed
Status: 4.2.2
Diagnostic-Code: smtp; 452 4.2.2 Mailbox full`
const b3 = classifyBounce(full)
check('4.2.2 mailbox full = soft, not an address failure', b3.type === 'soft' && !b3.addressFailure, JSON.stringify(b3))
const b4 = classifyBounce('Status: 5.2.2\nDiagnostic-Code: smtp; 552 5.2.2 mailbox full')
check('5.2.2 treated as soft', b4.type === 'soft')
const spam = classifyBounce('Remote server said: 550 5.7.1 message blocked as spam')
check('5.7.1 hard but NOT an address failure (never auto-suppress)', spam.type === 'hard' && !spam.addressFailure, JSON.stringify(spam))
const nocode = classifyBounce('Sorry, the user unknown at this host.')
check('no code: wording decides, honest about the missing code', nocode.type === 'hard' && nocode.code === undefined && nocode.addressFailure)
check('out-of-office reply is not a bounce', !looksLikeBounce({ from: 'a@b.com', subject: 'Automatic reply: Undeliverable?' }))
check('normal mail is not a bounce', !looksLikeBounce({ from: 'client@x.com', subject: 'Re: your update' }))

console.log('\n6. Delivery receipts (DSN)')
const exDelivered = 'Your message has been delivered to the following recipients:\n\nAnita Rao (anita@envirocare.example)\n\nSubject: Monthly update\n'
check('Exchange "Delivered:" receipt from postmaster', classifyDsn({ from: 'postmaster@envirocare.example', subject: 'Delivered: Monthly update', text: exDelivered }) === 'delivered')
check('machine-readable Action: delivered wins', classifyDsn({ from: 'mailer-daemon@x.example', subject: 'Delivery Status Notification', text: 'Action: delivered\nStatus: 2.0.0' }) === 'delivered')
check('"Relayed" is recorded as relayed, NOT delivered', classifyDsn({ from: 'postmaster@x.example', subject: 'Relayed: Monthly update', text: 'Your message has been relayed to these recipients or groups, but no delivery notification was sent by the destination server' }) === 'relayed')
check('delay notice is not a bounce and not delivery', classifyDsn({ from: 'postmaster@x.example', subject: 'Delayed: Monthly update', text: 'Delivery has been delayed' }) === 'delayed')
check('a person cannot fake a receipt by writing "Delivered:"', classifyDsn({ from: 'client@gmail.com', subject: 'Delivered: invoice', text: 'Your message has been delivered to the following recipients:' }) === 'unknown')
check('a bounce is still a bounce', classifyDsn({ from: 'postmaster@outlook.com', subject: 'Undeliverable: Your update', text: 'Delivery has failed to these recipients or groups:\nnobody@client.example\n550 5.1.10' }) === 'failed')
check('auto-reply never counts', classifyDsn({ from: 'postmaster@x.example', subject: 'Automatic reply: Delivered: x', text: '' }) === 'unknown')
check('ordinary mail is unknown', classifyDsn({ from: 'client@x.com', subject: 'Re: update', text: 'thanks' }) === 'unknown')
const rcpt = extractTargets('Final-Recipient: rfc822; anita@envirocare.example\nOriginal-Envelope-Id: Zk3_pQ9aBcDeFgHiJkLmNo\nAction: delivered\nX-Envirocare-Msg: Zk3_pQ9aBcDeFgHiJkLmNo')
check('token read from the envelope id and from our header (deduplicated)', rcpt.tokens.length === 1 && rcpt.tokens[0] === 'Zk3_pQ9aBcDeFgHiJkLmNo', JSON.stringify(rcpt.tokens))
check('recipient read from a plain-text receipt', extractTargets(exDelivered).emails.includes('anita@envirocare.example'), JSON.stringify(extractTargets(exDelivered).emails))

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed === 0 ? 0 : 1)
