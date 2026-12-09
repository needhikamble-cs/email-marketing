import { NextResponse } from 'next/server'

import { auth } from '@/auth'
import { isAuthDisabled } from '@/lib/authConfig'
import { getUser, type Role } from '@/lib/users'

export interface Actor {
  id: string
  role: Role
}

/**
 * Re-checks the caller against the database (not just the cookie) before an
 * account-changing action. Returns the caller, or a ready 401/403 response.
 */
export async function requireUser(): Promise<Actor | NextResponse> {
  if (isAuthDisabled()) return { id: 'dev-bypass', role: 'admin' }
  const session = await auth()
  const id = session?.user?.id
  if (!id) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  const user = await getUser(id)
  if (!user || !user.active) {
    return NextResponse.json({ error: 'Your account is disabled. Ask the administrator.' }, { status: 401 })
  }
  return { id: user.id, role: user.role }
}

export async function requireAdmin(): Promise<Actor | NextResponse> {
  const actor = await requireUser()
  if (actor instanceof NextResponse) return actor
  if (actor.role !== 'admin') {
    return NextResponse.json({ error: 'Only an administrator can do this.' }, { status: 403 })
  }
  return actor
}
