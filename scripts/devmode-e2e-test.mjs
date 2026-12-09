/**
 * Development mode end-to-end check: ALLOW_LOCAL_BASE_URL=true with PUBLIC_BASE_URL on localhost.
 * Real sends must be refused for anyone outside the sender's domain and allowed for colleagues.
 *
 * Start the app on a throw-away database first:
 *   MONGODB_DB=envirocare_campaigns_test_devmode AUTH_DISABLED=true
 *   PUBLIC_BASE_URL=http://localhost:3100 ALLOW_LOCAL_BASE_URL=true  npx next dev -p 3100
 * then:  node --env-file=.env.local scripts/devmode-e2e-test.mjs [baseUrl]
 *
 * Refuses to run unless MONGODB_DB contains "test", and drops that database at the end.
 */
import { MongoClient } from 'mongodb'

import { startFakeSmtp } from './fake-smtp.mjs'

const BASE = process.argv[2] ?? 'http://localhost:3100'
const SMTP_PORT = 2528
const dbName = process.env.MONGODB_DB?.trim() || 'envirocare_campaigns'
if (!/test/i.test(dbName)) {
  console.error(`Refusing to run: MONGODB_DB is "${dbName}". Use a database whose name contains "test".`)
  process.exit(2)
}

let passed = 0
let failed = 0
const check = (label, ok, detail = '') => {
  if (ok) { passed += 1; console.log(`  PASS  ${label}`) } else { failed += 1; console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (path, method = 'GET', body) => {
  const res = await fetch(`${BASE}${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, ...data }
}

const mongo = new MongoClient(process.env.MONGODB_URI ?? '')
const smtp = await startFakeSmtp(SMTP_PORT)

try {
  await mongo.connect()
  console.log(`\nDevelopment mode check against ${BASE}, database "${dbName}"\n`)

  const cfg = await api('/api/config')
  check('config reports development mode and no block', cfg.localLinks === true && cfg.baseUrlProblem === '', JSON.stringify([cfg.localLinks, cfg.baseUrlProblem]))

  const prof = await api('/api/profiles', 'POST', {
    label: 'ZZ dev mode', fromName: 'Envirocare Test', fromEmail: 'sender@envirocare.test', replyTo: '',
    host: '127.0.0.1', port: SMTP_PORT, secure: false, authUser: 'sender@envirocare.test', password: 'test-password',
  })
  check('profile created', prof.ok, JSON.stringify(prof))

  const body = (rows) => ({
    profileId: prof.profile.id, campaignName: 'ZZ dev mode', subject: 'Hello {{Name}}',
    html: '<html><body><p>Hello {{Name}}</p><a href="https://www.envirocare.example/x">Link</a></body></html>',
    placeholders: ['Name'], mapping: { Name: 'Name' }, emailColumn: 'Email', headers: ['Name', 'Email'], rows,
    ratePerMinute: 120, maxRetries: 0, trackEngagement: true, acknowledgedWarnings: true,
  })

  const mixed = await api('/api/send/start', 'POST', body([
    { Name: 'Colleague', Email: 'colleague@envirocare.test' },
    { Name: 'Client', Email: 'client@example.test' },
  ]))
  check('a list that includes an outside address is refused', mixed.status === 400 && mixed.code === 'dev-mode-recipients', JSON.stringify(mixed))
  check('the message names the reason and says how many', /Development mode is on/.test(mixed.error ?? '') && /1 recipient is outside/.test(mixed.error ?? ''), mixed.error)
  check('nothing was sent while refused', smtp.state.messages.length === 0)

  const lookalike = await api('/api/send/start', 'POST', body([{ Name: 'Evil', Email: 'x@envirocare.test.evil.example' }]))
  check('a look-alike domain is refused', lookalike.status === 400 && lookalike.code === 'dev-mode-recipients')

  const own = await api('/api/send/start', 'POST', body([
    { Name: 'One', Email: 'one@envirocare.test' },
    { Name: 'Two', Email: 'TWO@Envirocare.Test' },
  ]))
  check('colleagues on the sender domain are accepted', own.ok && !!own.runId, JSON.stringify(own))
  for (let i = 0; i < 40 && smtp.state.messages.length < 2; i += 1) await sleep(500)
  check('both colleagues received the email', smtp.state.messages.length === 2, String(smtp.state.messages.length))
  const first = smtp.state.messages[0]?.data ?? ''
  check('links in the email point at localhost (so they work on this computer)', /http:\/\/localhost:3100\/t\/open\//.test(first) && /http:\/\/localhost:3100\/u\//.test(first))
} catch (err) {
  failed += 1
  console.log(`  FAIL  unexpected error — ${err instanceof Error ? err.stack : err}`)
} finally {
  await smtp.close()
  await mongo.db(dbName).dropDatabase().catch(() => {})
  await mongo.close()
}

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed === 0 ? 0 : 1)
