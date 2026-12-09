/**
 * End-to-end check of Manage Lists against a real server and a real MongoDB, using REAL sign-ins
 * (one administrator and two staff users), so permissions and per-user favourites are tested properly.
 *
 *   # terminal 1 - a TEST copy of the app, with sign-in ON (do NOT use AUTH_DISABLED):
 *   MONGODB_DB=envirocare_lists_test AUTH_SECRET=test-secret-for-lists ADMIN_EMAIL=admin-test@example.com \
 *     ADMIN_PASSWORD=AdminTestPass123! npm run dev -- -p 3100
 *   # terminal 2:
 *   node --env-file=.env.local scripts/lists-e2e-test.mjs [baseUrl]
 *
 * SAFETY: writes test data and DROPS the database at the end. Refuses to run unless MONGODB_DB contains "test".
 * Never run the dev server inside the folder of the live production app: use a copy.
 */
import { MongoClient } from 'mongodb'

const BASE = process.argv[2] ?? 'http://localhost:3100'
const dbName = process.env.MONGODB_DB?.trim() || 'envirocare_campaigns'
if (!/test/i.test(dbName)) {
  console.error(`Refusing to run: MONGODB_DB is "${dbName}". Use a database whose name contains "test".`)
  process.exit(2)
}
const ADMIN = { email: 'admin-test@example.com', password: 'AdminTestPass123!' }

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

/** A tiny signed-in client: keeps its own cookies. */
class Client {
  cookies = new Map()
  async raw(path, init = {}) {
    const headers = { ...(init.headers ?? {}), cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') }
    const res = await fetch(`${BASE}${path}`, { redirect: 'manual', ...init, headers })
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';')
      const i = pair.indexOf('=')
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1))
    }
    return res
  }
  async api(path, method = 'GET', body) {
    const res = await this.raw(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, status: res.status, ...data }
  }
  async login(email, password) {
    const csrf = await (await this.raw('/api/auth/csrf')).json()
    const res = await this.raw('/api/auth/callback/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfToken: csrf.csrfToken, email, password, json: 'true' }),
    })
    const me = await this.raw('/api/auth/session')
    const s = await me.json()
    return Boolean(s?.user?.id) && res.status < 400
  }
}

const mongo = new MongoClient(process.env.MONGODB_URI ?? '')
const ids = (r) => (r.lists ?? []).map((l) => l.id)
const names = (r) => (r.lists ?? []).map((l) => l.name)
const row = (name, email, extra = {}) => ({ 'Client name': name, Email: email, ...extra })

async function main() {
  await mongo.connect()
  const db = mongo.db(dbName)
  console.log(`\nManage Lists test against ${BASE}, database "${dbName}"\n`)

  // --- 0. Sign in -------------------------------------------------------------
  console.log('0. Sign-in and users')
  const admin = new Client()
  let ok = await admin.login(ADMIN.email, ADMIN.password)
  check('administrator signs in', ok, 'is the server running with sign-in ON and ADMIN_EMAIL / ADMIN_PASSWORD set?')
  if (!ok) throw new Error('Cannot continue without an administrator session.')
  const mk = async (name, email) => {
    const r = await admin.api('/api/users', 'POST', { name, email, password: 'StaffTestPass123!', role: 'user' })
    check(`staff user "${name}" created`, r.ok, r.error)
  }
  await mk('Asha Staff', 'asha-test@example.com')
  await mk('Bala Staff', 'bala-test@example.com')
  const asha = new Client()
  const bala = new Client()
  check('Asha signs in', await asha.login('asha-test@example.com', 'StaffTestPass123!'))
  check('Bala signs in', await bala.login('bala-test@example.com', 'StaffTestPass123!'))
  const ashaId = (await asha.api('/api/lists/owners')).me.id
  const balaId = (await bala.api('/api/lists/owners')).me.id
  const adminId = (await admin.api('/api/lists/owners')).me.id
  check('the owner picker lists active staff', (await admin.api('/api/lists/owners')).owners.length === 3)
  check('signed-out callers are refused', (await new Client().api('/api/lists/manage')).status === 401)

  // --- 1. Create --------------------------------------------------------------
  console.log('\n1. Create list')
  let r = await asha.api('/api/lists', 'POST', {
    name: '  Marketing Contacts  ',
    description: 'Quarterly newsletter audience',
    tags: ['Newsletter', 'newsletter', ' Pune '],
    headers: ['Client name', 'Email', 'City'],
    emailColumn: 'Email',
    rows: [
      { 'Client name': 'Asha', Email: 'a1@example.com', City: 'Thane' },
      { 'Client name': 'Bala', Email: 'a2@example.com', City: 'Pune' },
      { 'Client name': 'Chitra', Email: 'a3@example.com', City: '' },
      { 'Client name': 'Repeat', Email: 'A1@example.com', City: '' },
    ],
  })
  check('list created from a sheet', r.ok && r.list?.name === 'Marketing Contacts', JSON.stringify(r).slice(0, 200))
  const marketing = r.list?.id
  check('the report shows 3 imported and 1 repeat skipped', r.report?.imported === 3 && r.report?.skippedDuplicate === 1, JSON.stringify(r.report))
  let doc = await db.collection('lists').findOne({ id: marketing })
  check('saved in MongoDB with owner, description, tags and account', doc?.ownerId === ashaId && doc?.description === 'Quarterly newsletter audience' && doc?.tags?.join(',') === 'Newsletter,Pune' && doc?.accountId, JSON.stringify(doc))
  check('the contacts are stored too', (await db.collection('contacts').countDocuments({ listId: marketing })) === 3)

  r = await asha.api('/api/lists', 'POST', { name: 'marketing contacts', allowEmpty: true })
  check('a duplicate name is refused (any case)', !r.ok && /already/i.test(r.error ?? ''), r.error)
  r = await asha.api('/api/lists', 'POST', { name: '   ', allowEmpty: true })
  check('a blank name is refused', !r.ok, r.error)
  r = await asha.api('/api/lists', 'POST', { name: 'Too long', description: 'x'.repeat(501), allowEmpty: true })
  check('a description over 500 characters is refused', !r.ok, r.error)

  r = await bala.api('/api/lists', 'POST', { name: 'Water Clients', allowEmpty: true, ownerId: ashaId })
  check('staff cannot create a list for someone else', r.status === 403, `${r.status} ${r.error}`)
  r = await bala.api('/api/lists', 'POST', { name: 'Water Clients', allowEmpty: true, description: 'Empty to start', tags: ['Water'] })
  check('an empty list can be created', r.ok && (await db.collection('contacts').countDocuments({ listId: r.list?.id })) === 0, JSON.stringify(r).slice(0, 200))
  const water = r.list?.id
  r = await admin.api('/api/lists', 'POST', { name: 'Admin Made For Bala', allowEmpty: true, ownerId: balaId })
  check('an administrator can create a list owned by someone else', r.ok)
  const forBala = r.list?.id
  r = await admin.api('/api/lists', 'POST', { name: 'Ghost Owner', allowEmpty: true, ownerId: 'no-such-user' })
  check('an owner who is not an active user is refused', !r.ok, r.error)

  r = await admin.api('/api/lists', 'POST', {
    name: 'Food Lab Clients',
    headers: ['Client name', 'Email'],
    emailColumn: 'Email',
    rows: [row('Don', 'a1@example.com'), row('Esha', 'e2@example.com'), row('Farid', 'e3@example.com'), row('Gita', 'e4@example.com'), row('Hari', 'e5@example.com')],
    tags: ['Food'],
  })
  check('a second list with 5 contacts', r.ok && r.report?.imported === 5)
  const food = r.list.id
  // A "legacy" list: created before owners existed.
  await db.collection('lists').insertOne({
    id: 'legacy-list-1', name: 'Legacy Old List', headers: ['Client name', 'Email'], emailColumn: 'Email', sheetFilename: 'old.xlsx',
    createdAt: '2026-01-10T06:00:00.000Z', updatedAt: '2026-01-10T06:00:00.000Z',
  })
  await db.collection('contacts').insertMany(
    ['l1', 'l2'].map((k, i) => ({ id: `legacy-c-${k}`, listId: 'legacy-list-1', seq: i + 1, email: `${k}@example.com`, valid: true, values: { 'Client name': k, Email: `${k}@example.com` }, search: k, categoryIds: [] })),
  )

  // --- 2. Display, counts -----------------------------------------------------
  console.log('\n2. List display and counts')
  r = await asha.api('/api/lists/manage?pageSize=50')
  const by = Object.fromEntries((r.lists ?? []).map((l) => [l.name, l]))
  check('every list shows up with its real count', by['Marketing Contacts']?.contactCount === 3 && by['Food Lab Clients']?.contactCount === 5 && by['Water Clients']?.contactCount === 0 && by['Legacy Old List']?.contactCount === 2, JSON.stringify(Object.values(by).map((l) => [l.name, l.contactCount])))
  check('owner names come from the user records', by['Marketing Contacts']?.ownerName === 'Asha Staff' && by['Food Lab Clients']?.ownerName === 'Administrator' && by['Legacy Old List']?.ownerName === 'Unassigned', JSON.stringify([by['Marketing Contacts']?.ownerName, by['Food Lab Clients']?.ownerName, by['Legacy Old List']?.ownerName]))
  check('created date is the stored one', by['Legacy Old List']?.createdAt === '2026-01-10T06:00:00.000Z')
  check('the same address in two lists is allowed (a1@ is in Marketing and Food)', (await db.collection('contacts').countDocuments({ email: 'a1@example.com' })) === 2)
  check('the total is the number of lists', r.total === 5 && r.facets.all === 5, `${r.total}`)

  // --- 3. Edit ----------------------------------------------------------------
  console.log('\n3. Edit list')
  r = await asha.api('/api/lists', 'PATCH', { id: marketing, name: 'Marketing Contacts 2026', description: 'Updated text', tags: ['Newsletter'] })
  check('the owner can edit name, description and tags', r.ok, r.error)
  doc = await db.collection('lists').findOne({ id: marketing })
  check('the edit is in MongoDB and updatedAt moved', doc.name === 'Marketing Contacts 2026' && doc.description === 'Updated text' && doc.updatedAt > doc.createdAt)
  r = await asha.api('/api/lists', 'PATCH', { id: marketing, name: 'food lab clients' })
  check('renaming onto an existing name is refused', !r.ok, r.error)
  r = await asha.api('/api/lists', 'PATCH', { id: marketing, name: 'Marketing Contacts 2026' })
  check('saving without changing the name is fine', r.ok, r.error)
  r = await bala.api('/api/lists', 'PATCH', { id: marketing, description: 'hacked' })
  check('another staff member cannot edit it', r.status === 403, `${r.status}`)
  r = await admin.api('/api/lists', 'PATCH', { id: marketing, description: 'Admin touched' })
  check('an administrator can', r.ok)
  r = await asha.api('/api/lists', 'PATCH', { id: 'legacy-list-1', description: 'Old list, now described' })
  check('a list with no owner stays editable by staff', r.ok, r.error)
  r = await asha.api('/api/lists', 'PATCH', { id: marketing, ownerId: balaId })
  check('the owner can hand the list to another active user', r.ok, r.error)
  r = await asha.api('/api/lists', 'PATCH', { id: marketing, description: 'no longer mine' })
  check('after handing over, the old owner can no longer edit', r.status === 403)
  await admin.api('/api/lists', 'PATCH', { id: marketing, ownerId: ashaId })

  // --- 4. Contacts in a list --------------------------------------------------
  console.log('\n4. Add, remove and import contacts')
  r = await asha.api(`/api/lists/contacts?listId=${marketing}`)
  check('the details call returns list info', r.ok && r.info?.contactCount === 3 && r.info?.ownerName === 'Asha Staff' && r.info?.canEdit === true, JSON.stringify(r.info))
  check('and the contacts', r.total === 3 && r.contacts.length === 3)
  r = await bala.api(`/api/lists/contacts?listId=${marketing}`)
  check('another staff member sees it read-only (canEdit false)', r.info?.canEdit === false)
  r = await asha.api('/api/lists/contacts', 'POST', { listId: marketing, values: { 'Client name': 'Newcomer', Email: 'new1@example.com', City: 'Goa' }, categoryIds: [] })
  check('a contact can be added', r.ok, r.error)
  r = await asha.api('/api/lists/contacts', 'POST', { listId: marketing, values: { 'Client name': 'Dup', Email: 'NEW1@example.com' }, categoryIds: [] })
  check('a repeat address in the same list is refused', !r.ok, r.error)
  r = await bala.api('/api/lists/contacts', 'POST', { listId: marketing, values: { 'Client name': 'Nope', Email: 'nope@example.com' }, categoryIds: [] })
  check('a non-owner cannot add contacts', r.status === 403)
  check('the count went to 4', (await asha.api(`/api/lists/manage?q=Marketing`)).lists[0].contactCount === 4)

  r = await asha.api('/api/lists/import', 'POST', {
    listId: marketing,
    headers: ['client_name', 'EMAIL', 'Phone'],
    emailColumn: 'EMAIL',
    rows: [
      { client_name: 'Imp One', EMAIL: 'imp1@example.com', Phone: '111' },
      { client_name: 'Imp Two', EMAIL: 'a2@example.com', Phone: '222' },
      { client_name: 'Imp Three', EMAIL: '', Phone: '333' },
      { client_name: 'Imp Four', EMAIL: 'not-an-email', Phone: '444' },
    ],
  })
  check('import: 2 added (one of them invalid), 1 repeat and 1 blank skipped', r.ok && r.report.added === 2 && r.report.skippedDuplicate === 1 && r.report.skippedBlankEmail === 1 && r.report.invalid === 1, JSON.stringify(r.report ?? r))
  check('import: a new column (Phone) was added to the list', r.report?.addedColumns?.join() === 'Phone', JSON.stringify(r.report?.addedColumns))
  doc = await db.collection('lists').findOne({ id: marketing })
  check('import: columns matched by name (client_name filled "Client name")', doc.headers.includes('Phone') && (await db.collection('contacts').findOne({ listId: marketing, email: 'imp1@example.com' })).values['Client name'] === 'Imp One')

  r = await asha.api('/api/lists/contacts/bulk', 'POST', { action: 'add', listId: water, contactIds: [] })
  check('adding with no contacts chosen is refused', !r.ok)
  r = await bala.api('/api/lists/contacts/bulk', 'POST', { action: 'add', listId: water, fromListId: marketing })
  check('copy every contact of another list into Water Clients', r.ok && r.report.added === 6, JSON.stringify(r.report ?? r))
  const copied = await db.collection('contacts').findOne({ listId: water, email: 'a1@example.com' })
  check('the copy is its own record in the new list', copied && copied.id !== (await db.collection('contacts').findOne({ listId: marketing, email: 'a1@example.com' })).id)
  check('contacts belong to several lists at once', (await db.collection('contacts').countDocuments({ email: 'a1@example.com' })) === 3)
  r = await bala.api('/api/lists/contacts/bulk', 'POST', { action: 'add', listId: water, fromListId: marketing })
  check('adding the same contacts again adds nothing (no duplicates)', r.ok && r.report.added === 0 && r.report.skippedDuplicate === 6)

  const watersRows = (await bala.api(`/api/lists/contacts?listId=${water}&pageSize=50`)).contacts
  const toRemove = watersRows.filter((c) => c.email === 'a1@example.com' || c.email === 'a2@example.com').map((c) => c.id)
  r = await bala.api('/api/lists/contacts/bulk', 'POST', { action: 'remove', listId: water, ids: toRemove })
  check('remove two contacts from Water Clients', r.ok && r.removed === 2, JSON.stringify(r))
  check('they are gone there but still in Marketing', (await db.collection('contacts').countDocuments({ listId: water })) === 4 && (await db.collection('contacts').countDocuments({ listId: marketing, email: { $in: ['a1@example.com', 'a2@example.com'] } })) === 2)
  const some = (await asha.api(`/api/lists/contacts?listId=${marketing}&pageSize=50`)).contacts.filter((c) => ['a1@example.com', 'a3@example.com'].includes(c.email)).map((c) => c.id)
  r = await asha.api('/api/lists/contacts/bulk', 'POST', { action: 'copy', listId: marketing, targetListId: forBala, ids: some })
  check('"copy to another list" respects the target list permissions', r.status === 403)
  r = await asha.api('/api/lists/contacts/bulk', 'POST', { action: 'copy', listId: marketing, targetListId: food, ids: some })
  check('copy to a list that is not yours is refused', r.status === 403)
  r = await admin.api('/api/lists/contacts/bulk', 'POST', { action: 'copy', listId: marketing, targetListId: forBala, ids: some })
  check('an administrator can copy into any list', r.ok && r.report.added === 2, JSON.stringify(r))

  // --- 5. All Contacts --------------------------------------------------------
  console.log('\n5. All Contacts integration')
  r = await asha.api('/api/contacts/all?pageSize=100')
  const totalContacts = await db.collection('contacts').countDocuments({})
  check('All Contacts shows every contact of every list', r.total === totalContacts, `${r.total} vs ${totalContacts}`)
  const a1 = r.contacts.filter((c) => c.email === 'a1@example.com')
  check('and says how many lists hold an address', a1.length === 3 && a1.every((c) => c.listCount === 3), JSON.stringify(a1.map((c) => c.listCount)))
  r = await asha.api(`/api/contacts/all?listId=${food}`)
  check('filter by list', r.total === 5)
  r = await asha.api('/api/contacts/all?q=imp1')
  check('search finds a contact (it is in two lists, so two records)', r.total === 2 && r.contacts.every((c) => c.email === 'imp1@example.com'), String(r.total))
  r = await asha.api('/api/contacts/all?status=invalid')
  check('filter: invalid addresses', r.total === 2 && r.contacts.every((c) => c.email === 'not-an-email'), JSON.stringify(r.contacts?.map((c) => c.email)))

  // --- 6. Opt-in (unsubscribe) -----------------------------------------------
  console.log('\n6. Form opt-in filter (real consent state: unsubscribed)')
  await db.collection('contacts').updateOne({ listId: food, email: 'e2@example.com' }, { $set: { subscriptionStatus: 'unsubscribed', unsubscribedAt: new Date().toISOString() } })
  r = await asha.api('/api/lists/manage?optIn=has-unsubscribed')
  check('"has unsubscribed contacts" finds only Food Lab Clients', names(r).join() === 'Food Lab Clients', names(r).join())
  check('and shows the unsubscribed count', r.lists[0].unsubscribedCount === 1)
  r = await asha.api('/api/lists/manage?optIn=subscribed&pageSize=50')
  check('"fully subscribed" excludes it', r.total === 4 && !names(r).includes('Food Lab Clients'), names(r).join())
  check('an unknown opt-in value is ignored, not an error', (await asha.api('/api/lists/manage?optIn=double')).total === 5)

  // --- 7. Created-date filters -----------------------------------------------
  console.log('\n7. Created-date filters')
  const dayMs = 86_400_000
  const ago = (d) => new Date(Date.now() - d * dayMs).toISOString()
  await db.collection('lists').updateOne({ id: water }, { $set: { createdAt: ago(3) } })
  await db.collection('lists').updateOne({ id: food }, { $set: { createdAt: ago(20) } })
  await db.collection('lists').updateOne({ id: forBala }, { $set: { createdAt: ago(60) } })
  await db.collection('lists').updateOne({ id: 'legacy-list-1' }, { $set: { createdAt: ago(200) } })
  r = await asha.api('/api/lists/manage?created=today&pageSize=50')
  check('Today: only the list made today', names(r).join() === 'Marketing Contacts 2026', names(r).join())
  r = await asha.api('/api/lists/manage?created=7d&pageSize=50')
  check('Last 7 days: today and 3 days ago', r.total === 2 && names(r).includes('Water Clients'), names(r).join())
  r = await asha.api('/api/lists/manage?created=30d&pageSize=50')
  check('Last 30 days: also the 20-day-old list', r.total === 3 && names(r).includes('Food Lab Clients'), names(r).join())
  r = await asha.api('/api/lists/manage?created=90d&pageSize=50')
  check('Last 90 days: also the 60-day-old list', r.total === 4 && names(r).includes('Admin Made For Bala'), names(r).join())
  const d = (n) => new Date(Date.now() - n * dayMs + 330 * 60_000).toISOString().slice(0, 10)
  r = await asha.api(`/api/lists/manage?created=custom&from=${d(25)}&to=${d(10)}`)
  check('Custom range picks only lists inside it', names(r).join() === 'Food Lab Clients', names(r).join())
  r = await asha.api(`/api/lists/manage?created=custom&from=${d(3)}&to=${d(3)}`)
  check('a one-day custom range includes that whole day', names(r).join() === 'Water Clients', names(r).join())
  r = await asha.api(`/api/lists/manage?created=custom&from=${d(1)}&to=${d(10)}`)
  check('start after end is refused with a message', !r.ok && /after/.test(r.error ?? ''), r.error)
  r = await asha.api(`/api/lists/manage?created=custom&from=${d(25)}`)
  check('a custom range with only a start date works', r.ok && r.total === 3, `${r.total}`)

  // --- 8. Owner filter, view, tags -------------------------------------------
  console.log('\n8. Owner filter, "my lists", tags')
  r = await asha.api(`/api/lists/manage?owners=${ashaId}&pageSize=50`)
  check('owner filter: Asha\'s lists', names(r).join() === 'Marketing Contacts 2026', names(r).join())
  r = await asha.api(`/api/lists/manage?owners=${ashaId},${balaId}&pageSize=50`)
  check('owner filter allows several owners', r.total === 3, names(r).join())
  r = await asha.api('/api/lists/manage?owners=none')
  check('owner filter: unassigned lists', names(r).join() === 'Legacy Old List')
  r = await asha.api('/api/lists/manage?view=mine')
  check('"my lists" is the signed-in user\'s lists', r.total === 1 && r.facets.mine === 1)
  r = await bala.api('/api/lists/manage?view=mine&pageSize=50')
  check('and differs per user', names(r).sort().join() === 'Admin Made For Bala,Water Clients', names(r).join())
  r = await asha.api(`/api/lists/manage?owners=${adminId}&created=30d`)
  check('filters combine (owner + date)', names(r).join() === 'Food Lab Clients')
  r = await asha.api(`/api/lists/manage?owners=${adminId}&optIn=subscribed`)
  check('filters combine (owner + opt-in)', r.total === 0, names(r).join())
  r = await asha.api('/api/lists/manage?tag=newsletter')
  check('tag filter ignores case', names(r).join() === 'Marketing Contacts 2026')
  check('tag facets are counted', (await asha.api('/api/lists/manage')).facets.tags.some((t) => t.tag === 'Food' && t.n === 1))

  // --- 9. Search --------------------------------------------------------------
  console.log('\n9. Search')
  r = await asha.api('/api/lists/manage?q=water')
  check('search by list name', names(r).join() === 'Water Clients')
  r = await asha.api('/api/lists/manage?q=described')
  check('search by description', names(r).join() === 'Legacy Old List', names(r).join())
  r = await asha.api('/api/lists/manage?q=Asha')
  check('search by owner name', names(r).join() === 'Marketing Contacts 2026', names(r).join())
  r = await asha.api(`/api/lists/manage?q=lab&created=30d`)
  check('search works together with filters', names(r).join() === 'Food Lab Clients')
  r = await asha.api('/api/lists/manage?q=zzzz-nothing')
  check('no match = an empty result, not an error', r.ok && r.total === 0 && r.lists.length === 0)

  // --- 10. Sorting ------------------------------------------------------------
  console.log('\n10. Sorting')
  const sorted = async (s) => names(await asha.api(`/api/lists/manage?sort=${s}&pageSize=50`)).join(' | ')
  check('Recently created', (await sorted('created_desc')) === 'Marketing Contacts 2026 | Water Clients | Food Lab Clients | Admin Made For Bala | Legacy Old List', await sorted('created_desc'))
  check('Oldest created', (await sorted('created_asc')) === 'Legacy Old List | Admin Made For Bala | Food Lab Clients | Water Clients | Marketing Contacts 2026')
  check('Name A–Z', (await sorted('name_asc')) === 'Admin Made For Bala | Food Lab Clients | Legacy Old List | Marketing Contacts 2026 | Water Clients', await sorted('name_asc'))
  check('Name Z–A', (await sorted('name_desc')) === 'Water Clients | Marketing Contacts 2026 | Legacy Old List | Food Lab Clients | Admin Made For Bala')
  const mc = await asha.api('/api/lists/manage?sort=contacts_desc&pageSize=50')
  const counts = mc.lists.map((l) => l.contactCount)
  check('Most contacts', counts.every((c, i) => i === 0 || counts[i - 1] >= c) && mc.lists[0].name === 'Marketing Contacts 2026', counts.join())
  const lc = (await asha.api('/api/lists/manage?sort=contacts_asc&pageSize=50')).lists.map((l) => l.contactCount)
  check('Least contacts', lc.every((c, i) => i === 0 || lc[i - 1] <= c), lc.join())
  await db.collection('lists').updateOne({ id: 'legacy-list-1' }, { $set: { updatedAt: new Date(Date.now() + 60_000).toISOString() } })
  check('Recently updated uses the stored update time', (await asha.api('/api/lists/manage?sort=updated_desc')).lists[0].name === 'Legacy Old List')
  check('an unknown sort falls back safely', (await asha.api('/api/lists/manage?sort=weird')).ok)

  // --- 11. Pagination ---------------------------------------------------------
  console.log('\n11. Paging')
  r = await asha.api('/api/lists/manage?pageSize=2&sort=name_asc')
  check('page 1 of 3 has 2 lists', r.lists.length === 2 && r.pages === 3 && r.total === 5)
  const p3 = await asha.api('/api/lists/manage?pageSize=2&sort=name_asc&page=3')
  check('page 3 has the last list', p3.lists.length === 1 && p3.page === 3)
  check('a page past the end is clamped', (await asha.api('/api/lists/manage?pageSize=2&page=99')).page === 3)

  // --- 12. Favourites ---------------------------------------------------------
  console.log('\n12. Favourites (stored per user in the database)')
  r = await asha.api('/api/lists/favorite', 'POST', { listId: food, favorite: true })
  check('mark a favourite', r.ok)
  r = await asha.api('/api/lists/favorite', 'POST', { listId: water, favorite: true })
  check('mark another', r.ok)
  check('saved in MongoDB, one record per user and list', (await db.collection('list_favorites').countDocuments({ userId: ashaId })) === 2)
  await asha.api('/api/lists/favorite', 'POST', { listId: food, favorite: true })
  check('marking twice does not duplicate', (await db.collection('list_favorites').countDocuments({ userId: ashaId, listId: food })) === 1)
  r = await asha.api('/api/lists/manage?view=favorites&pageSize=50')
  check('the favourites view shows them', names(r).sort().join() === 'Food Lab Clients,Water Clients' && r.facets.favorites === 2, names(r).join())
  r = await bala.api('/api/lists/manage?view=favorites&pageSize=50')
  check('another user\'s favourites are separate', r.total === 0 && r.facets.favorites === 0)
  check('each row carries its own favourite flag', (await asha.api('/api/lists/manage?q=Food')).lists[0].favorite === true && (await bala.api('/api/lists/manage?q=Food')).lists[0].favorite === false)
  r = await asha.api('/api/lists/favorite', 'POST', { listId: water, favorite: false })
  check('remove a favourite', r.ok && (await db.collection('list_favorites').countDocuments({ userId: ashaId })) === 1)
  check('favouriting a list that does not exist is refused', (await asha.api('/api/lists/favorite', 'POST', { listId: 'nope', favorite: true })).status === 404)

  // --- 13. Bulk actions -------------------------------------------------------
  console.log('\n13. Bulk selection and actions')
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'update', ids: [marketing, food, water], addTags: ['Q4'], description: 'Bulk text' })
  check('bulk update: own list changed, others skipped (not owner)', r.ok && r.done === 1 && r.notAllowed === 2, JSON.stringify(r))
  doc = await db.collection('lists').findOne({ id: marketing })
  check('bulk update saved description and tag', doc.description === 'Bulk text' && doc.tags.includes('Q4') && doc.tags.includes('Newsletter'))
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'update', ids: [marketing], removeTags: ['q4'] })
  check('bulk update can remove a tag (any case)', r.ok && !(await db.collection('lists').findOne({ id: marketing })).tags.includes('Q4'))
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'update', ids: [marketing] })
  check('bulk update with nothing to change is refused', !r.ok)
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'owner', ids: [food], ownerId: ashaId })
  check('staff cannot take over someone else\'s list', r.ok && r.done === 0 && r.notAllowed === 1, JSON.stringify(r))
  r = await admin.api('/api/lists/bulk', 'POST', { action: 'owner', ids: [water, forBala], ownerId: ashaId })
  check('an administrator can change the owner of several lists', r.ok && r.done === 2, JSON.stringify(r))
  check('the new owner is stored', (await db.collection('lists').countDocuments({ ownerId: ashaId })) === 3)
  r = await admin.api('/api/lists/bulk', 'POST', { action: 'owner', ids: [water], ownerId: 'no-such-user' })
  check('the new owner must be an active user', !r.ok, r.error)
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'favorite', filter: { view: 'mine' }, favorite: true })
  check('bulk favourite on "everything matching the filter"', r.ok && r.done === 3, JSON.stringify(r))
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'favorite', ids: [], favorite: true })
  check('an empty selection is refused', !r.ok)

  // export
  let res = await asha.raw(`/api/lists/export-lists?ids=${marketing},${food}`)
  let csv = await res.text()
  check('export selected lists: CSV with header and 2 rows', res.status === 200 && /text\/csv/.test(res.headers.get('content-type')) && csv.trim().split(/\r?\n/).length === 3, csv.slice(0, 200))
  check('the CSV holds real values (name, count, owner)', /Marketing Contacts 2026/.test(csv) && /Asha Staff/.test(csv) && /,6,/.test(csv), csv.slice(0, 400))
  res = await asha.raw('/api/lists/export-lists?created=7d')
  csv = await res.text()
  check('export follows the current filters', csv.trim().split(/\r?\n/).length === 1 + 2, csv)
  res = await asha.raw(`/api/lists/export?id=${marketing}`)
  csv = await res.text()
  check('export one list\'s contacts', res.status === 200 && /imp1@example.com/.test(csv))

  // --- 14. Delete keeps contacts ---------------------------------------------
  console.log('\n14. Delete lists (contacts are kept)')
  const beforeContacts = await db.collection('contacts').countDocuments({ listId: forBala })
  r = await bala.api(`/api/lists?id=${food}`, 'DELETE')
  check('a non-owner cannot delete a list', r.status === 403)
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'delete', ids: [forBala, food] })
  check('bulk delete: own list deleted, other skipped', r.ok && r.done === 1 && r.notAllowed === 1, JSON.stringify(r))
  check('the list is gone from the database', !(await db.collection('lists').findOne({ id: forBala })))
  const kept = await db.collection('contacts').find({ id: { $exists: true }, 'detachedFrom.listId': forBala }).toArray()
  check('its contacts are KEPT, not deleted', kept.length === beforeContacts && beforeContacts === 2, `${kept.length} kept, ${beforeContacts} before`)
  check('and flagged with the list they came from', kept.every((c) => c.detachedFrom.listName === 'Admin Made For Bala'))
  r = await asha.api('/api/contacts/all?status=detached')
  check('All Contacts shows them as "not in any list"', r.total === 2 && r.contacts.every((c) => c.detached) && r.totals.detached === 2, JSON.stringify(r.totals))
  check('a deleted list\'s favourite is removed', (await db.collection('list_favorites').countDocuments({ listId: forBala })) === 0)

  r = await asha.api(`/api/contacts/all?status=detached`)
  const orphanA1 = r.contacts.find((c) => c.email === 'a1@example.com')
  r = await asha.api('/api/lists/contacts/bulk', 'POST', { action: 'add', listId: water, contactIds: [orphanA1.id] })
  check('a contact that is in no list can be added to a list', r.ok && r.report.added === 1, JSON.stringify(r.report ?? r))
  r = await asha.api('/api/contacts/all?status=detached')
  check('adding it moves it: no leftover "not in any list" copy', r.total === 1 && r.contacts[0].email === 'a3@example.com', `${r.total}`)
  r = await asha.api('/api/contacts/all', 'DELETE', { ids: r.contacts.map((c) => c.id) })
  check('contacts in no list can be deleted on purpose', r.ok && r.deleted === 1, JSON.stringify(r))
  const liveIds = (await db.collection('contacts').find({ listId: marketing }).limit(1).toArray()).map((c) => c.id)
  r = await asha.api('/api/contacts/all', 'DELETE', { ids: liveIds })
  check('but this call can never delete a contact that is in a list', r.ok && r.deleted === 0 && (await db.collection('contacts').countDocuments({ id: liveIds[0] })) === 1, JSON.stringify(r))

  r = await admin.api(`/api/lists?id=${water}&deleteContacts=1`, 'DELETE')
  check('deleteContacts=1 deletes the list and its contacts when asked', r.ok && (await db.collection('contacts').countDocuments({ listId: water })) === 0 && (await db.collection('contacts').countDocuments({ 'detachedFrom.listId': water })) === 0)
  r = await asha.api(`/api/lists?id=${water}`, 'DELETE')
  check('deleting a list that is already gone says so', r.status === 404, `${r.status}`)
  check('the Manage Lists totals match the database', (await asha.api('/api/lists/manage')).total === (await db.collection('lists').countDocuments({})))

  // --- 15. Select all across pages -------------------------------------------
  console.log('\n15. Select-all across pages')
  for (let i = 1; i <= 25; i += 1) {
    await asha.api('/api/lists', 'POST', { name: `Bulk Sample ${String(i).padStart(2, '0')}`, allowEmpty: true, tags: ['bulk-sample'] })
  }
  r = await asha.api('/api/lists/manage?tag=bulk-sample&pageSize=10')
  check('25 lists match the tag, shown 10 at a time', r.total === 25 && r.lists.length === 10 && r.pages === 3)
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'update', filter: { tag: 'bulk-sample' }, addTags: ['reviewed'] })
  check('bulk update applies to ALL 25 matching lists, not just the 10 on screen', r.ok && r.done === 25, JSON.stringify(r))
  check('stored for every one', (await db.collection('lists').countDocuments({ tags: 'reviewed' })) === 25)
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'delete', filter: { tag: 'bulk-sample' } })
  check('bulk delete applies to all 25 and keeps the others', r.ok && r.done === 25 && (await db.collection('lists').countDocuments({ name: /^Bulk Sample/ })) === 0 && (await db.collection('lists').countDocuments({})) === 3, `${r.done} ${await db.collection('lists').countDocuments({})}`)
  r = await asha.api('/api/lists/bulk', 'POST', { action: 'delete', filter: { tag: 'bulk-sample' } })
  check('a selection that matches nothing is refused with a message', !r.ok && /No lists/.test(r.error ?? ''))

  // --- 16. Campaigns integration & persistence -------------------------------
  console.log('\n16. Campaigns integration and persistence')
  r = await asha.api('/api/lists')
  check('the campaign list picker still gets the saved lists', r.ok && r.lists.some((l) => l.id === marketing && l.contactCount === 6), JSON.stringify((r.lists ?? []).map((l) => [l.name, l.contactCount])))
  r = await asha.api('/api/lists/rows', 'POST', { id: marketing, placeholders: ['Client name'] })
  check('a list loads into a campaign with its rows and email column', r.ok && r.rows.length === 6 && r.auto.emailColumn === 'Email', JSON.stringify(r).slice(0, 200))
  check('contacts added later are included (live data, not a snapshot)', r.rows.some((x) => x.Email === 'imp1@example.com'))
  r = await asha.api('/api/lists/rows', 'POST', { id: 'legacy-list-1', placeholders: [] })
  check('an older list without an owner still loads', r.ok && r.rows.length === 2)
  r = await asha.api('/api/lists/rows', 'POST', { id: forBala, placeholders: [] })

  const fresh = new Client()
  await fresh.login('asha-test@example.com', 'StaffTestPass123!')
  r = await fresh.api('/api/lists/manage?sort=name_asc&pageSize=50')
  check('a brand-new session sees the same lists (cloud data, not browser storage)', r.ok && names(r).join() === 'Food Lab Clients,Legacy Old List,Marketing Contacts 2026', names(r).join())
  check('and Asha favourites are still there', r.lists.find((l) => l.name === 'Marketing Contacts 2026').favorite === true && r.lists.find((l) => l.name === 'Food Lab Clients').favorite === true)

  // --- 17. Account isolation --------------------------------------------------
  console.log('\n17. Account isolation')
  await db.collection('lists').insertOne({ id: 'other-account-list', name: 'Other Account List', headers: ['Email'], emailColumn: 'Email', accountId: 'some-other-account', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
  r = await admin.api('/api/lists/manage?pageSize=50')
  check('a list of another account is never shown', !names(r).includes('Other Account List'))
  r = await admin.api('/api/lists', 'PATCH', { id: 'other-account-list', description: 'x' })
  check('and cannot be edited', r.status === 404, `${r.status}`)
  r = await admin.api('/api/lists', 'POST', { name: 'Other Account List', allowEmpty: true })
  check('its name does not block a name in this account', r.ok, r.error)

  console.log(`\n${passed} passed, ${failed} failed`)
  await db.dropDatabase()
  await mongo.close()
  process.exit(failed ? 1 : 0)
}

main().catch(async (err) => {
  console.error('\nTest run stopped:', err)
  try {
    await mongo.db(dbName).dropDatabase()
    await mongo.close()
  } catch {}
  process.exit(1)
})
