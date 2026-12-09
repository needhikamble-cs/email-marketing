/**
 * End-to-end check of contact categories: create / rename / delete, assigning on
 * import and later, filtering, category-based campaign recipients (merge,
 * de-duplicate, do-not-send and unsubscribe exclusion), drafts, and that old
 * saved lists keep working.
 *
 *   MONGODB_DB=envirocare_campaigns_test AUTH_DISABLED=true npm run dev -- -p 3100   (one terminal)
 *   node --env-file=.env.local scripts/categories-test.mjs [baseUrl]                  (another)
 *
 * SAFETY: it writes test data and DROPS the database when it finishes, so it
 * refuses to run unless MONGODB_DB contains "test".
 */
import { MongoClient } from 'mongodb'

const BASE = process.argv[2] ?? 'http://localhost:3100'
const dbName = process.env.MONGODB_DB?.trim() || 'envirocare_campaigns'
if (!/test/i.test(dbName)) {
  console.error(`Refusing to run: MONGODB_DB is "${dbName}". Use a database whose name contains "test".`)
  process.exit(2)
}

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

const api = async (path, method = 'GET', body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, ...data }
}

const mongo = new MongoClient(process.env.MONGODB_URI ?? '')
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')

async function main() {
  await mongo.connect()
  const db = mongo.db(dbName)
  console.log(`\nCategories test against ${BASE}, database "${dbName}"\n`)

  // --- 1. Defaults ------------------------------------------------------------
  console.log('1. Default categories')
  let r = await api('/api/categories')
  const names = (r.categories ?? []).map((c) => c.name)
  check('six defaults seeded', sameSet(names, ['Clients', 'Candidates', 'Employees', 'HR', 'Vendors', 'Marketing']), names.join(','))
  r = await api('/api/categories')
  check('second call does not duplicate', r.categories.length === 6, String(r.categories.length))
  const cat = Object.fromEntries(r.categories.map((c) => [c.name, c.id]))
  check('stored in MongoDB', (await db.collection('categories').countDocuments()) === 6)

  // --- 2. Create / rename / delete -------------------------------------------
  console.log('\n2. Create, rename, delete')
  r = await api('/api/categories', 'POST', { name: '  Auditors  ' })
  check('custom category created (trimmed)', r.ok && r.category.name === 'Auditors', JSON.stringify(r))
  const auditors = r.category.id
  r = await api('/api/categories', 'POST', { name: 'auditors' })
  check('duplicate name rejected, case-insensitive', !r.ok && /already exists/.test(r.error ?? ''), r.error)
  r = await api('/api/categories', 'POST', { name: 'x'.repeat(41) })
  check('over-long name rejected', !r.ok, r.error)
  r = await api('/api/categories', 'POST', { name: '   ' })
  check('blank name rejected', !r.ok, r.error)
  r = await api('/api/categories', 'PATCH', { id: auditors, name: 'Regulators' })
  check('rename works', r.ok && r.category.name === 'Regulators', JSON.stringify(r))
  r = await api('/api/categories', 'PATCH', { id: auditors, name: 'vendors' })
  check('rename onto an existing name rejected', !r.ok, r.error)
  r = await api('/api/categories', 'PATCH', { id: cat.HR, name: 'People & Culture' })
  check('a default category can be renamed', r.ok)
  await api('/api/categories', 'PATCH', { id: cat.HR, name: 'HR' })

  // --- 3. Import with categories ---------------------------------------------
  console.log('\n3. Import with categories')
  r = await api('/api/lists', 'POST', {
    name: 'List A (clients)',
    headers: ['Client name', 'Email', 'City'],
    emailColumn: 'Email',
    rows: [
      { 'Client name': 'Asha', Email: 'asha@example.com', City: 'Thane' },
      { 'Client name': 'Bala', Email: 'bala@example.com', City: 'Pune' },
      { 'Client name': 'Chitra', Email: 'chitra@example.com', City: '' },
      { 'Client name': 'Bad', Email: 'not-an-email', City: 'X' },
      { 'Client name': 'Dev', Email: 'dev@example.com', City: 'Goa' },
    ],
    categoryIds: [cat.Clients, cat.Marketing],
  })
  check('list A saved', r.ok && r.report?.imported === 5, JSON.stringify(r.report ?? r))
  const listA = r.list?.id
  r = await api('/api/lists', 'POST', {
    name: 'List B (vendors)',
    headers: ['Name', 'Email ID', 'Company'],
    emailColumn: 'Email ID',
    rows: [
      { Name: 'Asha K', 'Email ID': 'ASHA@example.com', Company: 'Acme' }, // same person as A, different case
      { Name: 'Esha', 'Email ID': 'esha@example.com', Company: 'Zed' },
      { Name: 'Farid', 'Email ID': 'farid@example.com', Company: 'Yo' },
    ],
    categoryIds: [cat.Vendors],
  })
  check('list B saved (different columns)', r.ok && r.report?.imported === 3, JSON.stringify(r.report ?? r))
  const listB = r.list?.id
  r = await api('/api/lists', 'POST', { name: 'Bad cat', headers: ['Email'], emailColumn: 'Email', rows: [{ Email: 'q@example.com' }], categoryIds: ['nope'] })
  check('unknown category id on import rejected', !r.ok, r.error)
  check('...and no list left behind', !(await db.collection('lists').findOne({ name: 'Bad cat' })))

  const dbContact = await db.collection('contacts').findOne({ listId: listA, email: 'asha@example.com' })
  check('relationship stored on the contact in MongoDB', sameSet(dbContact?.categoryIds ?? [], [cat.Clients, cat.Marketing]))

  // --- 4. Legacy lists keep working ------------------------------------------
  console.log('\n4. Lists saved before categories existed')
  const now = new Date().toISOString()
  await db.collection('lists').insertOne({ id: 'legacy-list', name: 'Legacy', headers: ['Name', 'Email'], emailColumn: 'Email', sheetFilename: '', createdAt: now, updatedAt: now })
  await db.collection('contacts').insertMany(
    ['one', 'two', 'three'].map((n, i) => ({
      id: `legacy-${n}`, listId: 'legacy-list', seq: i, email: `${n}@legacy.test`, valid: true,
      values: { Name: n, Email: `${n}@legacy.test` }, search: `${n} ${n}@legacy.test`, createdAt: now, updatedAt: now,
    })),
  )
  r = await api('/api/lists')
  const legacy = r.lists.find((l) => l.id === 'legacy-list')
  check('legacy list still listed with its contacts', legacy?.contactCount === 3, JSON.stringify(legacy))
  r = await api('/api/lists/contacts?listId=legacy-list')
  check('legacy contacts load with empty categories', r.ok && r.total === 3 && r.contacts.every((c) => Array.isArray(c.categoryIds) && c.categoryIds.length === 0))
  r = await api('/api/lists/rows', 'POST', { id: 'legacy-list', placeholders: ['Name'] })
  check('legacy list still usable as campaign rows', r.ok && r.rows.length === 3 && r.auto.emailColumn === 'Email')
  r = await api('/api/lists/contacts', 'PUT', { listId: 'legacy-list', id: 'legacy-one', values: { Name: 'One!', Email: 'one@legacy.test' } })
  check('editing a legacy contact without categories works', r.ok && r.contact.categoryIds.length === 0)
  r = await api('/api/lists/contacts', 'PUT', { listId: 'legacy-list', id: 'legacy-one', values: { Name: 'One!', Email: 'one@legacy.test' }, categoryIds: [cat.Employees] })
  check('categories can be added to a legacy contact later', r.ok && r.contact.categoryIds[0] === cat.Employees)

  // --- 5. Edit later + bulk ---------------------------------------------------
  console.log('\n5. Edit categories later, bulk')
  r = await api(`/api/lists/contacts?listId=${listA}&pageSize=200`)
  const idOf = (email) => r.contacts.find((c) => c.email === email)?.id
  const bala = idOf('bala@example.com')
  let u = await api('/api/lists/contacts', 'PUT', { listId: listA, id: bala, values: { 'Client name': 'Bala', Email: 'bala@example.com', City: 'Pune' }, categoryIds: [cat.Clients] })
  check('contact categories replaced on edit', u.ok && sameSet(u.contact.categoryIds, [cat.Clients]))
  u = await api('/api/lists/contacts', 'PUT', { listId: listA, id: bala, values: { 'Client name': 'Bala R', Email: 'bala@example.com', City: 'Pune' } })
  check('edit without categoryIds leaves them alone', u.ok && sameSet(u.contact.categoryIds, [cat.Clients]))
  u = await api('/api/lists/contacts', 'PUT', { listId: listA, id: bala, values: { 'Client name': 'Bala', Email: 'bala@example.com', City: 'Pune' }, categoryIds: ['nope'] })
  check('unknown category on edit rejected', !u.ok)
  u = await api('/api/lists/contacts', 'POST', { listId: listA, values: { 'Client name': 'Gita', Email: 'gita@example.com', City: 'Goa' }, categoryIds: [cat.Candidates] })
  check('new contact can be created with a category', u.ok && sameSet(u.contact.categoryIds, [cat.Candidates]))

  u = await api('/api/categories/assign', 'POST', { listId: listA, contactIds: [idOf('asha@example.com'), idOf('chitra@example.com')], add: [cat.HR], remove: [cat.Marketing] })
  check('bulk add + remove on selected contacts', u.ok && u.matched === 2, JSON.stringify(u))
  r = await api(`/api/lists/contacts?listId=${listA}&pageSize=200`)
  const asha = r.contacts.find((c) => c.email === 'asha@example.com')
  check('bulk result correct', sameSet(asha.categoryIds, [cat.Clients, cat.HR]), JSON.stringify(asha.categoryIds))
  check('bulk touched only selected', sameSet(r.contacts.find((c) => c.email === 'dev@example.com').categoryIds, [cat.Clients, cat.Marketing]))
  u = await api('/api/categories/assign', 'POST', { listId: listB, add: [cat.Marketing] })
  check('apply to whole list', u.ok && u.matched === 3)
  u = await api('/api/categories/assign', 'POST', { listId: listB })
  check('bulk with nothing to do rejected', !u.ok)

  // --- 6. Filters --------------------------------------------------------------
  console.log('\n6. Category filters')
  r = await api(`/api/lists/contacts?listId=${listA}&categories=${cat.Candidates}`)
  check('list filter: one category', r.ok && r.total === 1 && r.contacts[0].email === 'gita@example.com')
  r = await api(`/api/lists/contacts?listId=${listA}&categories=${cat.HR},${cat.Candidates}`)
  check('list filter: several categories = any of them', r.total === 3, String(r.total))
  r = await api(`/api/lists/contacts?listId=legacy-list&categories=none`)
  check('list filter: uncategorised', r.total === 2, String(r.total))
  r = await api(`/api/categories/contacts?categories=${cat.Marketing}`)
  check('cross-list filter finds contacts of both lists', r.ok && new Set(r.contacts.map((c) => c.listName)).size === 2, JSON.stringify(r.contacts?.map((c) => c.listName)))
  r = await api(`/api/categories/contacts?categories=${cat.Marketing}&q=esha`)
  check('cross-list filter + search', r.total === 1 && r.contacts[0].email === 'esha@example.com', String(r.total))
  r = await api('/api/categories/contacts?categories=')
  check('cross-list filter needs a category', !r.ok)
  r = await api('/api/categories')
  const counts = Object.fromEntries(r.categories.map((c) => [c.name, c.contactCount]))
  check('category counts are right', counts.Clients === 5 && counts.Vendors === 3 && counts.Marketing === 5, JSON.stringify(counts))

  // --- 7. Campaign recipients --------------------------------------------------
  console.log('\n7. Campaign recipients by category')
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients], placeholders: ['Client name', 'City'] })
  // Clients: asha, bala, chitra, bad(invalid), dev  => 5 matched, 1 invalid, 4 recipients
  check('single category: counts', r.ok && r.stats.matched === 5 && r.stats.invalid === 1 && r.stats.recipients === 4 && r.rows.length === 4, JSON.stringify(r.stats ?? r))
  check('auto-mapping from the real columns', r.auto.mapping['Client name'] === 'Client name' && r.emailColumn === 'Email')

  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients, cat.Vendors], placeholders: ['Client name'] })
  // Clients: 5 records (4 valid + 1 bad), Vendors: asha(dup), esha, farid
  check('two categories merge both lists', r.ok && r.stats.matched === 8 && r.stats.duplicates === 1 && r.stats.invalid === 1 && r.stats.recipients === 6, JSON.stringify(r.stats ?? r))
  check('counts add up', r.stats.matched === r.stats.duplicates + r.stats.invalid + r.stats.suppressed + r.stats.recipients)
  const emails = r.rows.map((x) => x[r.emailColumn].toLowerCase())
  check('no repeated address', new Set(emails).size === emails.length)
  check('different email column names are unified', r.emailColumn === 'Email' && r.headers[0] === 'Email' && r.headers.includes('Company') && r.headers.includes('Name'), JSON.stringify(r.headers))
  check('values from the other list fill blanks', r.rows.every((x) => x.Email) && r.rows.find((x) => x.Email.toLowerCase() === 'esha@example.com').Company === 'Zed')
  check('a repeat fills blanks of the kept row', r.rows.find((x) => x.Email.toLowerCase() === 'asha@example.com').Company === 'Acme')

  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients, cat.Marketing] })
  const overlap = r.rows.length
  check('a contact in two chosen categories counts once', r.ok && new Set(r.rows.map((x) => x[r.emailColumn].toLowerCase())).size === overlap)

  // do-not-send
  await api('/api/suppression', 'POST', { emails: 'BALA@example.com', reason: 'test do-not-send' })
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients] })
  check('do-not-send address excluded', r.stats.suppressed === 1 && !r.rows.some((x) => x.Email === 'bala@example.com') && r.stats.recipients === 3, JSON.stringify(r.stats))

  // unsubscribe through the public confirm endpoint
  await db.collection('messages').insertOne({
    token: 'unsub-test-token-0123456789', campaignName: 'T', runId: 'r', rowNumber: 1,
    email: 'dev@example.com', status: 'sent', createdAt: new Date(), openCount: 0, clickCount: 0,
  })
  const fd = new FormData()
  fd.append('from', 'page')
  const unsub = await fetch(`${BASE}/u/unsub-test-token-0123456789/confirm`, { method: 'POST', body: fd, redirect: 'manual' })
  check('unsubscribe request accepted', unsub.status === 303 || unsub.status === 200, String(unsub.status))
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients] })
  check('unsubscribed address excluded', r.stats.suppressed === 2 && !r.rows.some((x) => x.Email === 'dev@example.com') && r.stats.recipients === 2, JSON.stringify(r.stats))

  // everyone excluded
  await api('/api/suppression', 'POST', { emails: 'asha@example.com chitra@example.com' })
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients] })
  check('all excluded gives zero recipients, not an error', r.ok && r.rows.length === 0 && r.stats.recipients === 0)
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [] })
  check('no category chosen rejected', !r.ok)
  r = await api('/api/categories/recipients', 'POST', { categoryIds: ['nope'] })
  check('unknown category rejected', !r.ok)
  for (const e of ['bala@example.com', 'dev@example.com', 'asha@example.com', 'chitra@example.com']) {
    await api(`/api/suppression?email=${encodeURIComponent(e)}`, 'DELETE')
  }

  // --- 8. Draft campaign round trip -------------------------------------------
  console.log('\n8. Draft campaign with category recipients')
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients, cat.Vendors], placeholders: ['Client name'] })
  const rec = r
  const draft = await api('/api/campaigns', 'POST', {
    name: 'Cat test', step: 2, recipientCount: rec.rows.length,
    state: { campaignName: 'Cat test', listId: '', categoryIds: [cat.Clients, cat.Vendors], placeholders: ['Client name'], mapping: { 'Client name': 'Client name' }, emailColumn: rec.emailColumn, subject: 'Hi', headers: rec.headers },
    rows: rec.rows,
  })
  check('draft saved', draft.ok, draft.error)
  check('rows are not stored with a category draft', (await db.collection('campaign_rows').countDocuments({ campaignId: draft.campaign.id })) === 0)
  const reopened = await api(`/api/campaigns?id=${draft.campaign.id}`)
  check('categoryIds persisted in the draft', sameSet(reopened.campaign.state.categoryIds, [cat.Clients, cat.Vendors]))
  const v = await api('/api/validate', 'POST', {
    html: '<p>{{Client name}}</p>', subject: 'Hi', placeholders: ['Client name'],
    mapping: { 'Client name': 'Client name' }, emailColumn: rec.emailColumn, rows: rec.rows, allowDuplicates: false,
  })
  check('existing validation accepts the rows, all sendable', v.summary?.sendable === rec.rows.length && v.summary.duplicates === 0 && v.summary.suppressed === 0, JSON.stringify(v.summary))
  const dup = await api('/api/campaigns', 'POST', { duplicateOf: draft.campaign.id })
  check('duplicating a category campaign works', dup.ok && sameSet((await api(`/api/campaigns?id=${dup.campaign.id}`)).campaign.state.categoryIds, [cat.Clients, cat.Vendors]))
  await api(`/api/campaigns?id=${draft.campaign.id}`, 'DELETE')
  await api(`/api/campaigns?id=${dup.campaign.id}`, 'DELETE')

  // --- 9. Deleting ------------------------------------------------------------
  console.log('\n9. Deleting a category / list')
  const before = await db.collection('contacts').countDocuments()
  r = await api(`/api/categories?id=${cat.Vendors}`, 'DELETE')
  check('delete reports how many contacts lost the label', r.ok && r.removedFromContacts === 3, JSON.stringify(r))
  check('contacts themselves are kept', (await db.collection('contacts').countDocuments()) === before)
  check('no contact still carries the deleted id', (await db.collection('contacts').countDocuments({ categoryIds: cat.Vendors })) === 0)
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Clients, cat.Vendors] })
  check('draft pointing at a deleted category still resolves', r.ok && sameSet(r.missingCategoryIds, [cat.Vendors]) && r.categories.length === 1)
  r = await api('/api/categories/recipients', 'POST', { categoryIds: [cat.Vendors] })
  check('only deleted categories: clear error', !r.ok && /no longer exist/.test(r.error ?? ''), r.error)
  r = await api('/api/categories')
  check('deleted default is not re-seeded', r.categories.every((c) => c.name !== 'Vendors') && r.categories.length === 6, String(r.categories.length))
  r = await api(`/api/categories?id=${cat.Vendors}`, 'DELETE')
  check('deleting twice is a clean 404', r.status === 404)
  await api(`/api/lists?id=${listB}&deleteContacts=1`, 'DELETE')
  r = await api('/api/categories')
  check('deleting a list lowers category counts', r.categories.find((c) => c.name === 'Marketing').contactCount === 2, JSON.stringify(r.categories.map((c) => [c.name, c.contactCount])))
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
