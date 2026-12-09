/**
 * End-to-end check of everything that does not require a live SMTP server:
 * HTML parsing, preflight, spreadsheet parsing, auto-mapping, validation,
 * merge preview and suppression.
 *
 *   node --env-file=.env.local scripts/smoke-test.mjs [baseUrl]
 */
import fs from 'node:fs/promises'

const BASE = process.argv[2] ?? 'http://localhost:3100'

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

async function main() {
  console.log(`\nSmoke test against ${BASE}\n`)

  // --- 1. HTML parsing and preflight ---------------------------------------
  console.log('1. HTML template parsing')
  const html = await fs.readFile('Envirocare_Monthly_Update_Aug2026_DRAFT.html', 'utf8')
  const htmlForm = new FormData()
  htmlForm.append(
    'file',
    new File([html], 'Envirocare_Monthly_Update_Aug2026_DRAFT.html', { type: 'text/html' }),
  )
  const parsed = await fetch(`${BASE}/api/parse/html`, { method: 'POST', body: htmlForm }).then((r) =>
    r.json(),
  )

  check('placeholder {{Client name}} detected', parsed.placeholders?.includes('Client name'),
    JSON.stringify(parsed.placeholders))
  const issueIds = (parsed.issues ?? []).map((i) => i.id)
  check('draft bar warning raised', issueIds.includes('draft-bar'), issueIds.join(', '))
  check('missing unsubscribe warning raised', issueIds.includes('no-unsubscribe'), issueIds.join(', '))

  // --- 2. Spreadsheet parsing and auto-mapping -----------------------------
  console.log('\n2. Spreadsheet parsing')
  const xlsx = await fs.readFile('test-recipients.xlsx')
  const sheetForm = new FormData()
  sheetForm.append(
    'file',
    new File([xlsx], 'test-recipients.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  sheetForm.append('placeholders', JSON.stringify(parsed.placeholders))
  const sheet = await fetch(`${BASE}/api/parse/excel`, { method: 'POST', body: sheetForm }).then((r) =>
    r.json(),
  )

  check('5 data rows read', sheet.rows?.length === 5, `got ${sheet.rows?.length}`)
  check('email column auto-detected', sheet.auto?.emailColumn === 'Email', sheet.auto?.emailColumn)
  check(
    '{{Client name}} auto-mapped to "Client name"',
    sheet.auto?.mapping?.['Client name'] === 'Client name',
    JSON.stringify(sheet.auto?.mapping),
  )

  // --- 3. Validation --------------------------------------------------------
  console.log('\n3. Row validation')
  const validation = await fetch(`${BASE}/api/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      subject: '{{Client name}} — Envirocare regulatory update, August 2026',
      placeholders: parsed.placeholders,
      mapping: sheet.auto.mapping,
      emailColumn: sheet.auto.emailColumn,
      rows: sheet.rows,
    }),
  }).then((r) => r.json())

  // The test sheet deliberately sends 4 rows to the same address and 1 to a
  // malformed one, so by default only the first copy is sendable.
  check('duplicates skipped by default', validation.summary?.sendable === 1,
    JSON.stringify(validation.summary))
  check('3 duplicates detected', validation.summary?.duplicates === 3)
  check('1 blank merge value flagged', validation.summary?.missingValues === 1)
  check('no hard blockers', (validation.blockers ?? []).length === 0, JSON.stringify(validation.blockers))

  const invalidRow = validation.rows.find((r) => r.email === 'notanemail')
  check('malformed address blocked', invalidRow && !invalidRow.sendable)

  const allowDup = await fetch(`${BASE}/api/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      subject: 'x',
      placeholders: parsed.placeholders,
      mapping: sheet.auto.mapping,
      emailColumn: sheet.auto.emailColumn,
      rows: sheet.rows,
      allowDuplicates: true,
    }),
  }).then((r) => r.json())

  check('duplicates sendable when explicitly allowed', allowDup.summary?.sendable === 4,
    JSON.stringify(allowDup.summary))
  check('malformed address still blocked when duplicates allowed',
    allowDup.summary?.blocked === 1, JSON.stringify(allowDup.summary))

  // --- 4. Merge preview -----------------------------------------------------
  console.log('\n4. Merge and HTML escaping')
  const preview = await fetch(`${BASE}/api/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      subject: '{{Client name}} — August update',
      values: { 'Client name': 'Britannia & Co. Foods' },
    }),
  }).then((r) => r.json())

  check(
    'ampersand escaped in HTML body',
    preview.html?.includes('Dear Britannia &amp; Co. Foods,'),
    'escaping did not apply',
  )
  check(
    'subject merged unescaped',
    preview.subject === 'Britannia & Co. Foods — August update',
    preview.subject,
  )
  check('plain-text fallback generated', (preview.text?.length ?? 0) > 200, `${preview.text?.length} chars`)
  check('no unresolved placeholders', (preview.unresolved ?? []).length === 0)

  // XSS-shaped value must not become live markup.
  const xss = await fetch(`${BASE}/api/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      subject: 'x',
      values: { 'Client name': '<script>alert(1)</script>' },
    }),
  }).then((r) => r.json())
  check(
    'script tag from spreadsheet is escaped',
    xss.html?.includes('&lt;script&gt;') && !xss.html?.includes('<script>alert(1)</script>'),
  )

  // --- 5. Suppression list --------------------------------------------------
  console.log('\n5. Suppression list')
  const marker = 'smoke-test-suppressed@example.com'
  await fetch(`${BASE}/api/suppression`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emails: marker, reason: 'smoke test' }),
  })

  const withSuppressed = await fetch(`${BASE}/api/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      subject: 'x',
      placeholders: parsed.placeholders,
      mapping: sheet.auto.mapping,
      emailColumn: 'Email',
      rows: [{ Email: marker, 'Client name': 'Suppressed Ltd.' }],
    }),
  }).then((r) => r.json())

  check('suppressed address skipped', withSuppressed.summary?.suppressed === 1)
  check('suppressed address not sendable', withSuppressed.summary?.sendable === 0)

  await fetch(`${BASE}/api/suppression?email=${encodeURIComponent(marker)}`, { method: 'DELETE' })
  const after = await fetch(`${BASE}/api/suppression`).then((r) => r.json())
  check('suppression entry removed', !after.entries.some((e) => e.email === marker))

  // --- 6. Rejections --------------------------------------------------------
  console.log('\n6. Input rejection')
  const xlsForm = new FormData()
  xlsForm.append('file', new File(['junk'], 'old-list.xls', { type: 'application/vnd.ms-excel' }))
  xlsForm.append('placeholders', '[]')
  const xlsRes = await fetch(`${BASE}/api/parse/excel`, { method: 'POST', body: xlsForm })
  const xlsData = await xlsRes.json()
  check('legacy .xls rejected with guidance', xlsRes.status === 400 && /Save As/i.test(xlsData.error ?? ''),
    xlsData.error)

  const startRes = await fetch(`${BASE}/api/send/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profileId: 'does-not-exist',
      campaignName: 'x',
      subject: 'x',
      html,
      placeholders: ['Client name'],
      mapping: {},
      emailColumn: 'Email',
      headers: ['Email'],
      rows: [{ Email: 'a@b.com' }],
      acknowledgedWarnings: true,
    }),
  })
  const startData = await startRes.json()
  check('send blocked when a placeholder is unmapped', startRes.status === 400 &&
    /unmapped/i.test(startData.error ?? ''), startData.error)

  // --- 7. Database persistence ----------------------------------------------
  // Sender profiles now live in MongoDB. Check a profile survives a round trip
  // and that the password is never returned to the browser.
  console.log('\n7. Database persistence')
  const saved = await fetch(`${BASE}/api/profiles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      label: 'ZZ persistence check',
      fromName: 'Test',
      fromEmail: 'persist@test.local',
      replyTo: '',
      host: '127.0.0.1',
      port: 2525,
      secure: false,
      authUser: 'persist@test.local',
      password: 'x',
    }),
  })
  const savedBody = await saved.json()
  check('profile saves to the database', saved.status === 200, JSON.stringify(savedBody).slice(0, 160))

  try {
    const listed = await (await fetch(`${BASE}/api/profiles`)).json()
    const found = (listed.profiles ?? []).find((p) => p.id === savedBody.profile?.id)
    check('profile is listed after saving', Boolean(found))
    check('password and internal id never returned', found && !('passwordEnc' in found) && !('_id' in found))
  } finally {
    if (savedBody.profile?.id) {
      await fetch(`${BASE}/api/profiles?id=${savedBody.profile.id}`, { method: 'DELETE' })
    }
  }

  // --- 8. Saved contact lists ----------------------------------------------
  console.log('\n8. Saved contact lists')
  const post = (path, body, method = 'POST') =>
    fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const listName = `ZZ smoke list ${Date.now()}`
  let listId = null
  try {
    const created = await post('/api/lists', {
      name: listName,
      headers: ['Email', 'Client name'],
      emailColumn: 'Email',
      sheetFilename: 'smoke.xlsx',
      rows: [
        { Email: 'a@test.local', 'Client name': 'Alpha & Co.' },
        { Email: 'B@test.local', 'Client name': 'Beta' },
        { Email: 'b@test.local', 'Client name': 'Beta again' }, // repeat, different case
        { Email: '', 'Client name': 'No email' },
        { Email: 'not-an-email', 'Client name': 'Typo' },
      ],
    })
    const createdBody = await created.json()
    listId = createdBody.list?.id ?? null
    const rep = createdBody.report ?? {}
    check('list created', created.status === 200 && listId, JSON.stringify(createdBody).slice(0, 160))
    check('import counts are right',
      rep.imported === 3 && rep.skippedDuplicate === 1 && rep.skippedBlankEmail === 1 && rep.invalid === 1,
      JSON.stringify(rep))

    const dupName = await post('/api/lists', {
      name: listName.toUpperCase(), headers: ['Email'], emailColumn: 'Email', rows: [{ Email: 'x@test.local' }],
    })
    check('duplicate list name rejected (case-insensitive)', dupName.status === 400)

    const page = await (await fetch(`${BASE}/api/lists/contacts?listId=${listId}`)).json()
    check('contacts listed in sheet order', page.total === 3 && page.contacts[0]?.email === 'a@test.local')

    const found = await (await fetch(`${BASE}/api/lists/contacts?listId=${listId}&q=alpha`)).json()
    check('search finds a contact by any column', found.total === 1 && found.contacts[0].email === 'a@test.local')

    const invalid = await (await fetch(`${BASE}/api/lists/contacts?listId=${listId}&filter=invalid`)).json()
    check('invalid filter shows only bad addresses', invalid.total === 1 && invalid.contacts[0].valid === false)

    const added = await post('/api/lists/contacts', { listId, values: { Email: 'c@test.local', 'Client name': 'Gamma' } })
    const addedBody = await added.json()
    check('contact added', added.status === 200 && addedBody.contact?.email === 'c@test.local')
    const addDup = await post('/api/lists/contacts', { listId, values: { Email: 'C@test.local' } })
    check('repeat address rejected on add', addDup.status === 400)

    const edited = await post('/api/lists/contacts', {
      listId, id: addedBody.contact.id, values: { Email: 'c2@test.local', 'Client name': 'Gamma 2' },
    }, 'PUT')
    check('contact edited', edited.status === 200 && (await edited.json()).contact?.email === 'c2@test.local')

    const rows = await (await post('/api/lists/rows', { id: listId, placeholders: ['Client name'] })).json()
    check('saved list loads as campaign rows', rows.rows?.length === 4 && rows.headers?.[0] === 'Email')
    check('placeholder auto-mapped from the list', rows.auto?.mapping?.['Client name'] === 'Client name' &&
      rows.auto?.emailColumn === 'Email')

    const exported = await fetch(`${BASE}/api/lists/export?id=${listId}`)
    const exportedBytes = new Uint8Array(await exported.arrayBuffer())
    check('export is CSV with a BOM for Excel',
      exported.status === 200 && exportedBytes[0] === 0xef && exportedBytes[1] === 0xbb)

    const renamed = await post('/api/lists', { id: listId, name: listName + ' renamed' }, 'PATCH')
    check('list renamed', renamed.status === 200)

    const removed = await fetch(`${BASE}/api/lists/contacts?listId=${listId}&id=${addedBody.contact.id}`, { method: 'DELETE' })
    check('contact removed', removed.status === 200)
  } finally {
    if (listId) {
      const del = await fetch(`${BASE}/api/lists?id=${listId}`, { method: 'DELETE' })
      check('list deleted (cleanup)', del.status === 200)
      const gone = await fetch(`${BASE}/api/lists/contacts?listId=${listId}`)
      check('deleted list is gone', gone.status === 404)
    }
  }

  // --- 9. Saved templates (editor) ------------------------------------------
  console.log('\n9. Saved templates')
  const send = (method, body) =>
    fetch(`${BASE}/api/templates`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const tplIds = []
  try {
    const made = await send('POST', {
      name: 'ZZ smoke template',
      subject: '{{Client name}}, your update',
      mode: 'blocks',
      blocks: [
        { id: 'h1', type: 'heading', text: 'Hello {{Client name}}', align: 'left', size: 'large' },
        { id: 't1', type: 'text', text: '<script>x()</script> Site: {{Site name}}', align: 'left' },
        { id: 'f1', type: 'footer', text: 'Reply UNSUBSCRIBE to opt out.' },
      ],
      settings: { brandColor: '#112233' },
    })
    const madeBody = await made.json()
    const tpl = madeBody.template
    if (tpl?.id) tplIds.push(tpl.id)
    check('designed template saved', made.status === 200 && tpl?.mode === 'blocks', JSON.stringify(madeBody).slice(0, 160))
    check('placeholders found in subject and body',
      ['Client name', 'Site name'].every((p) => tpl?.placeholders?.includes(p)), JSON.stringify(tpl?.placeholders))
    check('created and updated timestamps set', Boolean(tpl?.createdAt) && Boolean(tpl?.updatedAt))

    const loaded = await (await fetch(`${BASE}/api/templates?id=${tpl.id}`)).json()
    check('server compiled the blocks to HTML', loaded.html?.includes('<!DOCTYPE html>') && loaded.html.includes('Hello {{Client name}}'))
    check('markup in text was escaped by the server', !loaded.html.includes('<script>') && loaded.html.includes('&lt;script&gt;'))
    check('blocks and settings come back for re-editing', loaded.blocks?.length === 3 && loaded.settings?.brandColor === '#112233')
    check('subject is stored', loaded.template?.subject === '{{Client name}}, your update')

    const bad = await send('POST', { name: 'ZZ bad', mode: 'blocks', blocks: [{ id: 'x', type: 'nonsense' }] })
    check('unknown block type rejected', bad.status === 400)

    await new Promise((r) => setTimeout(r, 15))
    const updated = await send('PUT', { id: tpl.id, name: 'ZZ smoke template v2', subject: 'New subject', mode: 'blocks',
      blocks: [{ id: 'h1', type: 'heading', text: 'Changed', align: 'center', size: 'medium' }] })
    const updatedBody = await updated.json()
    check('template updated', updated.status === 200 && updatedBody.template?.name === 'ZZ smoke template v2')
    check('updatedAt moved, createdAt kept',
      updatedBody.template?.updatedAt > tpl.updatedAt && updatedBody.template?.createdAt === tpl.createdAt)

    const dup = await send('POST', { duplicateOf: tpl.id })
    const dupBody = await dup.json()
    if (dupBody.template?.id) tplIds.push(dupBody.template.id)
    check('template duplicated as "(copy)"', dup.status === 200 && /\(copy\)$/.test(dupBody.template?.name ?? ''))
    const dupLoaded = await (await fetch(`${BASE}/api/templates?id=${dupBody.template.id}`)).json()
    check('copy keeps the blocks', dupLoaded.blocks?.[0]?.text === 'Changed')

    const imported = await send('POST', { name: 'ZZ imported html', mode: 'html', html: '<html><body><p>Hi {{Client name}}</p></body></html>' })
    const importedBody = await imported.json()
    if (importedBody.template?.id) tplIds.push(importedBody.template.id)
    check('uploaded HTML saved as an HTML template', imported.status === 200 && importedBody.template?.mode === 'html')

    const toHtml = await send('PUT', { id: tpl.id, name: 'ZZ smoke template v2', mode: 'html', html: '<table><tr><td>Raw</td></tr></table>' })
    check('switching to HTML works', toHtml.status === 200)
    const afterSwitch = await (await fetch(`${BASE}/api/templates?id=${tpl.id}`)).json()
    check('stale blocks dropped after switching to HTML', !afterSwitch.blocks && afterSwitch.html.includes('Raw'))

    const listed = await (await fetch(`${BASE}/api/templates`)).json()
    const ours = (listed.templates ?? []).filter((t) => tplIds.includes(t.id))
    check('library lists the templates without their HTML', ours.length === 3 && ours.every((t) => !('html' in t)))
    check('every listed template has timestamps and a mode', ours.every((t) => t.createdAt && t.updatedAt && t.mode))
  } finally {
    for (const id of tplIds) await fetch(`${BASE}/api/templates?id=${id}`, { method: 'DELETE' })
    if (tplIds.length) {
      const gone = await fetch(`${BASE}/api/templates?id=${tplIds[0]}`)
      check('templates deleted (cleanup)', gone.status === 400 || gone.status === 404)
    }
  }

  // --- 10. Campaign drafts (auto-save backing) -------------------------------
  console.log('\n10. Campaign drafts')
  const camp = (method, body) =>
    fetch(`${BASE}/api/campaigns`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const campIds = []
  try {
    const rows = [{ Email: 'a@test.local', 'Client name': 'Alpha' }, { Email: 'b@test.local', 'Client name': 'Beta' }]
    const created = await camp('POST', {
      name: 'ZZ smoke campaign', step: 2, recipientCount: 2, rows,
      state: { campaignName: 'ZZ smoke campaign', subject: 'Hello {{Client name}}', html: '<p>x</p>', listId: '', attachments: [] },
    })
    const createdBody = await created.json()
    const id = createdBody.campaign?.id
    if (id) campIds.push(id)
    check('draft created', created.status === 200 && createdBody.campaign?.status === 'draft', JSON.stringify(createdBody).slice(0, 160))

    const opened = await (await fetch(`${BASE}/api/campaigns?id=${id}`)).json()
    check('draft reopens with its state and step', opened.campaign?.state?.subject === 'Hello {{Client name}}' && opened.campaign?.step === 2)
    check('uploaded rows come back with the draft', opened.rows?.length === 2 && opened.rows[1]['Client name'] === 'Beta')

    const saved = await camp('PUT', { id, name: 'ZZ smoke campaign v2', step: 3, recipientCount: 2,
      state: { campaignName: 'ZZ smoke campaign v2', subject: 'Changed', html: '<p>x</p>', listId: '', attachments: [] } })
    check('auto-save update accepted', saved.status === 200)
    const reopened = await (await fetch(`${BASE}/api/campaigns?id=${id}`)).json()
    check('update without rows keeps the saved rows', reopened.rows?.length === 2 && reopened.campaign?.subject === 'Changed')

    const listed = await (await fetch(`${BASE}/api/campaigns`)).json()
    const mine = (listed.campaigns ?? []).find((c) => c.id === id)
    check('list shows the draft without its heavy state', mine && !('state' in mine) && mine.name === 'ZZ smoke campaign v2')

    const viaList = await camp('PUT', { id, name: 'ZZ smoke campaign v2', step: 2, recipientCount: 2,
      state: { campaignName: 'ZZ smoke campaign v2', subject: 'Changed', html: '<p>x</p>', listId: 'some-list', attachments: [] } })
    check('switching to a saved list accepted', viaList.status === 200)
    const afterList = await (await fetch(`${BASE}/api/campaigns?id=${id}`)).json()
    check('list-based draft stores no rows', afterList.rows === null)

    const missing = await camp('PUT', { id: 'does-not-exist', name: 'x', step: 0, state: {} })
    check('saving a deleted campaign gives a clear error', missing.status === 400 && /not found/i.test((await missing.json()).error ?? ''))

    const badStep = await camp('POST', { name: 'x', step: 9, state: {} })
    check('invalid step rejected', badStep.status === 400)

    const dup = await camp('POST', { duplicateOf: id })
    const dupBody = await dup.json()
    if (dupBody.campaign?.id) campIds.push(dupBody.campaign.id)
    check('campaign duplicated as a fresh draft', dup.status === 200 && /(copy)$/.test(dupBody.campaign?.name ?? '') && dupBody.campaign?.status === 'draft')
  } finally {
    for (const cid of campIds) await fetch(`${BASE}/api/campaigns?id=${cid}`, { method: 'DELETE' })
    if (campIds.length) {
      const gone = await fetch(`${BASE}/api/campaigns?id=${campIds[0]}`)
      check('campaigns deleted (cleanup)', gone.status === 400 || gone.status === 404)
    }
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  process.exit(failed === 0 ? 0 : 1)
}

await main()
