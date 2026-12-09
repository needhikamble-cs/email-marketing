/**
 * Checks that login protection is on. Run against a server started WITHOUT
 * AUTH_DISABLED (the other test scripts need it ON; this one needs it OFF).
 *
 *   node scripts/auth-test.mjs [baseUrl]
 */
const BASE = process.argv[2] ?? 'http://localhost:3200'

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

const get = (path, init = {}) => fetch(`${BASE}${path}`, { redirect: 'manual', ...init })

async function main() {
  console.log(`\nAuth test against ${BASE}\n`)

  console.log('1. Admin API routes reject anonymous callers')
  for (const path of [
    '/api/profiles',
    '/api/templates',
    '/api/suppression',
    '/api/logs',
    '/api/config',
    '/api/send/stream?runId=x',
    '/api/users',
  ]) {
    const res = await get(path)
    check(`GET ${path} -> 401`, res.status === 401, `status ${res.status}`)
  }
  for (const path of ['/api/send/start', '/api/send/test', '/api/send/control', '/api/attachments', '/api/users', '/api/account/password']) {
    const res = await get(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    check(`POST ${path} -> 401`, res.status === 401, `status ${res.status}`)
  }
  const del = await get('/api/profiles?id=x', { method: 'DELETE' })
  check('DELETE /api/profiles -> 401', del.status === 401, `status ${del.status}`)

  console.log('\n2. Pages redirect to /login')
  for (const path of ['/', '/settings', '/templates', '/suppression', '/logs', '/users', '/account']) {
    const res = await get(path)
    const loc = res.headers.get('location') ?? ''
    check(`${path} redirects to /login`, [302, 307, 308].includes(res.status) && loc.includes('/login'),
      `status ${res.status} location ${loc}`)
  }

  console.log('\n3. Public routes stay open')
  const login = await get('/login')
  check('/login loads', login.status === 200, `status ${login.status}`)
  const session = await get('/api/auth/session')
  check('/api/auth/session is reachable', session.status === 200, `status ${session.status}`)
  const t = await get('/t/open/x')
  check('/t/... is not blocked by login (404 until step 6)', t.status !== 401 && !(t.headers.get('location') ?? '').includes('/login'),
    `status ${t.status}`)
  const u = await get('/u/x')
  check('/u/... is not blocked by login (404 until step 6)', u.status !== 401 && !(u.headers.get('location') ?? '').includes('/login'),
    `status ${u.status}`)

  console.log(`\n${passed} passed, ${failed} failed\n`)
  process.exit(failed === 0 ? 0 : 1)
}

await main()
