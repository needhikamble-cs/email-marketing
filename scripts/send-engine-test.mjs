/**
 * Exercises the send engine end to end against a fake SMTP server: connection
 * verification, a real batch, retry behaviour, pause/resume, and the CSV logs.
 *
 *   node --env-file=.env.local scripts/send-engine-test.mjs [baseUrl]
 *
 * Needs MONGODB_URI (to check encryption at rest and to clean up test logs).
 *
 * Sends nothing to the internet — everything goes to 127.0.0.1.
 */
import { MongoClient } from 'mongodb'

import { startFakeSmtp } from './fake-smtp.mjs'

const BASE = process.argv[2] ?? 'http://localhost:3100'
const SMTP_PORT = 2526

let passed = 0
let failed = 0

function check(label, condition, detail = '') {
  if (condition) {
    passed += 1
    console.log(`  PASS  ${label}`)
  } else {
    failed += 1
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

const mongo = new MongoClient(process.env.MONGODB_URI ?? '')
const dbName = process.env.MONGODB_DB?.trim() || 'envirocare_campaigns'
// ignoreBOM keeps the leading BOM so the Excel-compatibility check can see it.
const fetchCsv = async (name) => {
  const res = await fetch(`${BASE}/api/logs?file=${encodeURIComponent(name)}`)
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await res.arrayBuffer())
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function json(url, options) {
  const res = await fetch(url, options)
  const text = await res.text()
  try {
    return { status: res.status, body: JSON.parse(text) }
  } catch {
    // The dev server returns an HTML error page while a route is recompiling.
    // Say so plainly rather than throwing a parser stack trace.
    throw new Error(
      `${url} returned ${res.status} with non-JSON content. ` +
        'If the dev server was still compiling, wait a moment and re-run. ' +
        `First 200 chars: ${text.slice(0, 200)}`,
    )
  }
}

async function main() {
  console.log(`\nSend engine test against ${BASE}\n`)

  await mongo.connect()
  const { state, close: closeSmtp } = await startFakeSmtp(SMTP_PORT)
  console.log(`  Fake SMTP on 127.0.0.1:${SMTP_PORT}\n`)

  // Tracked out here so cleanup runs even when an assertion throws midway —
  // a leftover test profile would otherwise pollute the real profiles list.
  let profileId = null
  let campaignId = null
  const createdLogs = []

  try {
    // --- 1. Profile + connection verification ------------------------------
    console.log('1. Sender profile')
    const created = await json(`${BASE}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'ZZ Automated test — delete me',
        fromName: 'Envirocare Test',
        fromEmail: 'test@envirocare.local',
        replyTo: '',
        host: '127.0.0.1',
        port: SMTP_PORT,
        secure: false,
        authUser: 'test@envirocare.local',
        password: 'test-password',
      }),
    })
    check('profile created', created.status === 200, JSON.stringify(created.body))
    profileId = created.body.profile?.id ?? null

    const listed = await json(`${BASE}/api/profiles`)
    const stored = listed.body.profiles.find((p) => p.id === profileId)
    check('password never returned to the client', stored && !('passwordEnc' in stored))

    const onDisk = await mongo.db(dbName).collection('profiles').findOne({ id: profileId })
    check(
      'password encrypted in the database',
      onDisk && !JSON.stringify(onDisk).includes('test-password'),
      'plaintext password found in the profiles collection',
    )

    const verified = await json(`${BASE}/api/profiles/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId }),
    })
    check('connection verified', verified.body.ok === true, JSON.stringify(verified.body))

    // --- 2. Test send -------------------------------------------------------
    console.log('\n2. Test send')
    const testSend = await json(`${BASE}/api/send/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId,
        to: 'preview@test.local',
        subject: '{{Client name}} — test',
        html: '<html><body><p>Dear {{Client name}},</p></body></html>',
        values: { 'Client name': 'Test & Co.' },
        attachments: [],
      }),
    })
    check('test message accepted', testSend.body.ok === true, JSON.stringify(testSend.body))

    // --- 3. Batch send ------------------------------------------------------
    console.log('\n3. Batch send with failures and retries')
    const rows = [
      { Email: 'one@test.local', 'Client name': 'Alpha & Sons' },
      { Email: 'reject@test.local', 'Client name': 'Bad Recipient Ltd' },
      { Email: 'flaky@test.local', 'Client name': 'Flaky Networks' },
      { Email: 'two@test.local', 'Client name': 'Beta Foods' },
      { Email: 'notanemail', 'Client name': 'Malformed Ltd' },
      { Email: 'three@test.local', 'Client name': 'Gamma Exports' },
    ]

    // A saved campaign, so we can check its status follows the run.
    const draft = await json(`${BASE}/api/campaigns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Automated engine test', step: 4, state: { subject: 'x' }, recipientCount: 6 }),
    })
    campaignId = draft.body.campaign?.id ?? null
    check('campaign draft created', draft.status === 200 && campaignId, JSON.stringify(draft.body))

    const started = await json(`${BASE}/api/send/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId,
        campaignId,
        campaignName: 'Automated engine test',
        subject: '{{Client name}} — Envirocare update',
        html:
          '<html><body><table><tr><td><p>Dear {{Client name}},</p>' +
          '<p>Unsubscribe by replying UNSUBSCRIBE.</p></td></tr></table></body></html>',
        placeholders: ['Client name'],
        mapping: { 'Client name': 'Client name' },
        emailColumn: 'Email',
        headers: ['Email', 'Client name'],
        rows,
        attachments: [],
        ratePerMinute: 120,
        maxRetries: 2,
        acknowledgedWarnings: true,
      }),
    })
    check('run started', started.status === 200, JSON.stringify(started.body))
    const runId = started.body.runId

    const second = await json(`${BASE}/api/send/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId,
        campaignName: 'Should be refused',
        subject: 'x',
        html: '<html><body>x</body></html>',
        placeholders: [],
        mapping: {},
        emailColumn: 'Email',
        headers: ['Email'],
        rows: [{ Email: 'a@test.local' }],
        acknowledgedWarnings: true,
      }),
    })
    check('a second concurrent run is refused', second.status === 409, JSON.stringify(second.body))

    // --- 4. Pause and resume ------------------------------------------------
    console.log('\n4. Pause and resume')
    await sleep(300)
    await json(`${BASE}/api/send/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId, action: 'pause' }),
    })
    const paused = await json(`${BASE}/api/send/control?runId=${runId}`)
    check('run reports paused', paused.body.run?.status === 'paused', paused.body.run?.status)

    const atPause = paused.body.run.processed
    await sleep(1200)
    const stillPaused = await json(`${BASE}/api/send/control?runId=${runId}`)
    check(
      'no messages sent while paused',
      stillPaused.body.run.processed === atPause,
      `${atPause} -> ${stillPaused.body.run.processed}`,
    )

    await json(`${BASE}/api/send/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId, action: 'resume' }),
    })

    // --- 5. Completion ------------------------------------------------------
    console.log('\n5. Results')
    let run = null
    for (let i = 0; i < 60; i += 1) {
      await sleep(500)
      const snapshot = await json(`${BASE}/api/send/control?runId=${runId}`)
      run = snapshot.body.run
      if (['completed', 'stopped', 'failed'].includes(run.status)) break
    }

    check('run completed', run?.status === 'completed', run?.status)

    // The campaign record must follow the run.
    await sleep(300)
    const camp = (await json(`${BASE}/api/campaigns?id=${campaignId}`)).body.campaign
    check('campaign marked sent', camp?.status === 'sent', camp?.status)
    check('campaign counts match the run', camp?.counts?.sent === 4 && camp?.counts?.failed === 1,
      JSON.stringify(camp?.counts))
    check('campaign is linked to the run', camp?.runId === runId)
    const edit = await json(`${BASE}/api/campaigns`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: campaignId, name: 'x', step: 0, state: {} }),
    })
    check('a sent campaign can no longer be edited', edit.status === 400, JSON.stringify(edit.body))
    check('4 sent', run?.sent === 4, `sent=${run?.sent}`)
    check('1 failed (permanent reject)', run?.failed === 1, `failed=${run?.failed}`)
    check('1 skipped (malformed address)', run?.skipped === 1, `skipped=${run?.skipped}`)

    const flaky = run?.results.find((r) => r.email === 'flaky@test.local')
    check('transient failure was retried and succeeded', flaky?.status === 'sent', flaky?.status)
    check('retry took 3 attempts', flaky?.attempts === 3, `attempts=${flaky?.attempts}`)

    const rejected = run?.results.find((r) => r.email === 'reject@test.local')
    check('permanent 550 not retried', rejected?.attempts === 1, `attempts=${rejected?.attempts}`)
    check('permanent failure recorded with SMTP detail', /550/.test(rejected?.error ?? ''),
      rejected?.error)

    // --- 6. CSV logs --------------------------------------------------------
    console.log('\n6. CSV logs')
    check('results CSV written', Boolean(run?.resultsCsv))
    check('failures CSV written', Boolean(run?.failuresCsv))

    const resultsCsv = await fetchCsv(run.resultsCsv)
    check('results CSV has a UTF-8 BOM for Excel', resultsCsv.charCodeAt(0) === 0xfeff)
    check('results CSV lists every row', resultsCsv.trim().split('\n').length === 7,
      `${resultsCsv.trim().split('\n').length} lines`)
    check('results CSV uses DD-Mon-YYYY dates', /\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/.test(resultsCsv))

    const failuresCsv = await fetchCsv(run.failuresCsv)
    check('failures CSV keeps the original columns',
      failuresCsv.includes('Email,Client name,Send Error'),
      failuresCsv.split('\n')[0])
    check('failures CSV contains the rejected row', failuresCsv.includes('reject@test.local'))

    // --- 7. Delivery actually reached the server ----------------------------
    console.log('\n7. Fake SMTP server saw the traffic')
    console.log(`       accepted: ${JSON.stringify(state.accepted)}`)

    // The batch's four successes, plus the single test message from step 2.
    const batchAccepted = state.accepted.filter((a) => a !== 'preview@test.local')
    check('batch delivered exactly 4 messages', batchAccepted.length === 4,
      JSON.stringify(batchAccepted))
    check('each successful recipient received exactly one copy',
      new Set(batchAccepted).size === batchAccepted.length, JSON.stringify(batchAccepted))
    check('rejected address never received a message',
      !state.accepted.includes('reject@test.local'))
    check('rejected address was attempted once', state.rejected.length === 1,
      `rejected=${state.rejected.length}`)

    // --- 8. Stop mid-run, and the live SSE stream ---------------------------
    console.log('\n8. Stop control and live progress stream')
    const bigRows = Array.from({ length: 40 }, (_, i) => ({
      Email: `bulk${i}@test.local`,
      'Client name': `Client ${i}`,
    }))

    const run2 = await json(`${BASE}/api/send/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId,
        campaignName: 'Automated stop test',
        subject: 'Stop test',
        html: '<html><body><table><tr><td>Hello {{Client name}}. Reply UNSUBSCRIBE to opt out.</td></tr></table></body></html>',
        placeholders: ['Client name'],
        mapping: { 'Client name': 'Client name' },
        emailColumn: 'Email',
        headers: ['Email', 'Client name'],
        rows: bigRows,
        attachments: [],
        ratePerMinute: 60,
        maxRetries: 0,
        acknowledgedWarnings: true,
      }),
    })
    const runId2 = run2.body.runId
    check('second run started after the first finished', Boolean(runId2), JSON.stringify(run2.body))

    // Read a few events off the SSE stream to prove live progress works.
    const events = []
    const streamRes = await fetch(`${BASE}/api/send/stream?runId=${runId2}`)
    const reader = streamRes.body.getReader()
    const decoder = new TextDecoder()
    const readUntil = Date.now() + 2500
    while (Date.now() < readUntil) {
      const { value, done } = await reader.read()
      if (done) break
      decoder
        .decode(value, { stream: true })
        .split('\n')
        .filter((l) => l.startsWith('data: '))
        .forEach((l) => events.push(JSON.parse(l.slice(6))))
      if (events.length >= 3) break
    }
    await reader.cancel().catch(() => {})

    check('SSE stream delivered progress events', events.length >= 2, `${events.length} events`)
    check('progress increases across events',
      events.at(-1)?.processed >= events[0]?.processed,
      `${events[0]?.processed} -> ${events.at(-1)?.processed}`)

    await json(`${BASE}/api/send/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runId: runId2, action: 'stop' }),
    })

    let stopped = null
    for (let i = 0; i < 30; i += 1) {
      await sleep(400)
      const snapshot = await json(`${BASE}/api/send/control?runId=${runId2}`)
      stopped = snapshot.body.run
      if (['completed', 'stopped', 'failed'].includes(stopped.status)) break
    }

    check('run reports stopped', stopped?.status === 'stopped', stopped?.status)
    check('stop happened before the whole batch went out',
      stopped?.processed < 40, `processed=${stopped?.processed} of 40`)
    check('stop still wrote a results CSV', Boolean(stopped?.resultsCsv))

    const partialCsv = await fetchCsv(stopped.resultsCsv)
    check('partial CSV records exactly what was sent',
      partialCsv.trim().split('\n').length === stopped.processed + 1,
      `${partialCsv.trim().split('\n').length - 1} rows vs processed=${stopped.processed}`)

    createdLogs.push(run.resultsCsv, run.failuresCsv, stopped.resultsCsv, stopped.failuresCsv)
  } finally {
    // Always runs, including when an assertion above throws. A leftover test
    // profile in data/profiles.json would show up in the real Sender profiles
    // list, and leftover CSVs would clutter the real Send logs page.
    if (profileId) {
      await fetch(`${BASE}/api/profiles?id=${profileId}`, { method: 'DELETE' }).catch(() => {})
    }
    if (campaignId) await fetch(`${BASE}/api/campaigns?id=${campaignId}`, { method: 'DELETE' }).catch(() => {})
    const logs = mongo.db(dbName).collection('run_logs')
    const results = mongo.db(dbName).collection('run_results')
    for (const name of createdLogs.filter(Boolean)) {
      await logs.deleteOne({ name }).catch(() => {})
    }

    // Sweep anything this script generated that was not tracked, e.g. when the
    // run was still writing when an assertion failed.
    await logs.deleteMany({ name: /Automated (engine|stop) test/ }).catch(() => {})
    await results.deleteMany({ campaignName: /Automated (engine|stop) test/ }).catch(() => {})


    console.log('\n  (test profile and test logs removed)')
    await closeSmtp()
    await mongo.close().catch(() => {})
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  process.exit(failed === 0 ? 0 : 1)
}

await main()
