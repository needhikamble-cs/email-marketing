import { NextResponse } from 'next/server'

import { auth } from '@/auth'
import { ADMIN_PATH_PREFIXES, PUBLIC_PATH_PREFIXES, isAuthDisabled } from '@/lib/authConfig'
import { getUserCached } from '@/lib/users'

const matches = (pathname: string, prefixes: string[]) =>
  prefixes.some((p) => pathname === p.replace(/\/$/, '') || pathname.startsWith(p.endsWith('/') ? p : `${p}/`))

/**
 * Every page and API route needs a signed-in, active user, except the public
 * prefixes (login, auth callbacks, tracking and unsubscribe links). The user
 * is re-checked against the database (cached for a few seconds) so a disabled
 * account or a changed role takes effect quickly, not at the end of the session.
 * API calls get a 401/403 JSON; pages are redirected.
 */
export default auth(async (req) => {
  if (isAuthDisabled()) return NextResponse.next()

  const { pathname } = req.nextUrl
  if (matches(pathname, PUBLIC_PATH_PREFIXES)) return NextResponse.next()

  const isApi = pathname.startsWith('/api/')
  const toLogin = (error?: string) => {
    const login = new URL('/login', req.nextUrl.origin)
    login.searchParams.set('callbackUrl', pathname + req.nextUrl.search)
    if (error) login.searchParams.set('error', error)
    return NextResponse.redirect(login)
  }

  const uid = req.auth?.user?.id
  if (!uid) {
    return isApi ? NextResponse.json({ error: 'Please sign in.' }, { status: 401 }) : toLogin()
  }

  let user
  try {
    user = await getUserCached(uid)
  } catch {
    return isApi
      ? NextResponse.json({ error: 'Cannot reach the user database. Try again shortly.' }, { status: 503 })
      : new NextResponse('Cannot reach the user database. Try again shortly.', { status: 503 })
  }
  if (!user || !user.active) {
    return isApi
      ? NextResponse.json({ error: 'Your account is disabled. Ask the administrator.' }, { status: 401 })
      : toLogin('Disabled')
  }

  if (matches(pathname, ADMIN_PATH_PREFIXES) && user.role !== 'admin') {
    return isApi
      ? NextResponse.json({ error: 'Only an administrator can do this.' }, { status: 403 })
      : NextResponse.redirect(new URL('/', req.nextUrl.origin))
  }
  return NextResponse.next()
})

export const config = {
  // Everything except Next's own static assets. Node runtime, because the
  // check above reads MongoDB.
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
