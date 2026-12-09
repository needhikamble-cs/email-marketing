import { randomBytes, randomUUID, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

import { col } from './db'

/**
 * Staff accounts, stored in the `users` collection (unique on id and email).
 * The administrator creates every account; there is no self sign-up.
 *
 * Passwords are never stored. We keep a salted scrypt hash only.
 */

export type Role = 'admin' | 'user'

export interface UserDoc {
  id: string
  email: string // always lowercase
  name: string
  role: Role
  active: boolean
  passwordHash: string
  createdAt: string
  updatedAt: string
  lastLoginAt?: string
}

/** What may cross to the browser. Never includes the hash. */
export interface PublicUser {
  id: string
  email: string
  name: string
  role: Role
  active: boolean
  createdAt: string
  lastLoginAt: string
}

/** Thrown for problems the person can fix (bad input, rule broken). Shown as-is. */
export class UserError extends Error {}

export const MIN_PASSWORD_LENGTH = 10

const users = () => col<UserDoc>('users')

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p })
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, saltB64, keyB64] = stored.split('$')
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false
  const expected = Buffer.from(keyB64, 'base64')
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  })
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function checkPasswordRules(password: string): void {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new UserError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
  }
  if (password.length > 200) throw new UserError('Password is too long (maximum 200 characters).')
}

// A real hash to compare against when the email is unknown, so "no such user"
// and "wrong password" take about the same time.
let dummyHash: Promise<string> | undefined
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(12).toString('hex')))

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toPublic(u: UserDoc): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt ?? '',
  }
}

function normaliseEmail(email: string): string {
  const e = String(email ?? '').trim().toLowerCase()
  if (!EMAIL_RE.test(e)) throw new UserError('Enter a valid email address.')
  return e
}

function cleanName(name: string): string {
  const n = String(name ?? '').trim()
  if (!n) throw new UserError('Enter the person’s name.')
  if (n.length > 100) throw new UserError('Name is too long (maximum 100 characters).')
  return n
}

function checkRole(role: unknown): Role {
  if (role !== 'admin' && role !== 'user') throw new UserError('Role must be Admin or User.')
  return role
}

async function activeAdminCount(): Promise<number> {
  return (await users()).countDocuments({ role: 'admin', active: true })
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listUsers(): Promise<PublicUser[]> {
  const docs = await (await users()).find({}).sort({ name: 1 }).toArray()
  return docs.map(toPublic)
}

export async function getUser(id: string): Promise<PublicUser | null> {
  const doc = await (await users()).findOne({ id })
  return doc ? toPublic(doc) : null
}

// Short-lived cache so the middleware can check "is this person still active,
// and what is their role?" on every request without a database call each time.
// A disabled account is therefore locked out within CACHE_MS, not at the end
// of the 8-hour session.
const CACHE_MS = 15_000
interface CacheGlobals {
  __envirocareUserCache?: Map<string, { at: number; user: PublicUser | null }>
}
const cg = globalThis as unknown as CacheGlobals
const cache = () => (cg.__envirocareUserCache ??= new Map())

export function forgetCachedUser(id: string): void {
  cache().delete(id)
}

export async function getUserCached(id: string): Promise<PublicUser | null> {
  const hit = cache().get(id)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.user
  const user = await getUser(id)
  cache().set(id, { at: Date.now(), user })
  return user
}

// ---------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------

/** Returns the user when email and password are right and the account is active; otherwise null. */
export async function authenticate(email: string, password: string): Promise<PublicUser | null> {
  const e = String(email ?? '').trim().toLowerCase()
  if (!e || typeof password !== 'string' || !password) return null

  await ensureFirstAdmin()
  const doc = await (await users()).findOne({ email: e })
  if (!doc) {
    await verifyPassword(password, await getDummyHash())
    return null
  }
  const ok = await verifyPassword(password, doc.passwordHash)
  if (!ok || !doc.active) return null

  const now = new Date().toISOString()
  await (await users()).updateOne({ id: doc.id }, { $set: { lastLoginAt: now } })
  return toPublic({ ...doc, lastLoginAt: now })
}

// ---------------------------------------------------------------------------
// First administrator
// ---------------------------------------------------------------------------

/**
 * If there are no users at all, create the first administrator from
 * ADMIN_EMAIL and ADMIN_PASSWORD (and optionally ADMIN_NAME). Does nothing once
 * any user exists, so those settings can be removed afterwards.
 */
export async function ensureFirstAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim()
  const password = process.env.ADMIN_PASSWORD
  if (!email || !password) return
  const coll = await users()
  if ((await coll.estimatedDocumentCount()) > 0) return
  try {
    await createUser({
      name: process.env.ADMIN_NAME?.trim() || 'Administrator',
      email,
      password,
      role: 'admin',
    })
    console.log(`[users] Created the first administrator (${email.toLowerCase()}). You can now remove ADMIN_PASSWORD from .env.local.`)
  } catch (err) {
    // A second request may have created it first, or the password breaks the rules.
    console.error(`[users] Could not create the first administrator: ${err instanceof Error ? err.message : err}`)
  }
}

// ---------------------------------------------------------------------------
// Admin actions
// ---------------------------------------------------------------------------

export async function createUser(input: {
  name: string
  email: string
  password: string
  role: Role
}): Promise<PublicUser> {
  const email = normaliseEmail(input.email)
  const name = cleanName(input.name)
  const role = checkRole(input.role)
  checkPasswordRules(input.password)

  const now = new Date().toISOString()
  const doc: UserDoc = {
    id: randomUUID(),
    email,
    name,
    role,
    active: true,
    passwordHash: await hashPassword(input.password),
    createdAt: now,
    updatedAt: now,
  }
  try {
    await (await users()).insertOne(doc)
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new UserError('A user with that email already exists.')
    }
    throw err
  }
  return toPublic(doc)
}

export async function updateUser(
  id: string,
  patch: { name?: string; role?: Role; active?: boolean; password?: string },
  actingUserId: string,
): Promise<PublicUser> {
  const coll = await users()
  const existing = await coll.findOne({ id })
  if (!existing) throw new UserError('That user no longer exists.')

  const set: Partial<UserDoc> = { updatedAt: new Date().toISOString() }
  if (patch.name !== undefined) set.name = cleanName(patch.name)
  if (patch.role !== undefined) set.role = checkRole(patch.role)
  if (patch.active !== undefined) set.active = Boolean(patch.active)
  if (patch.password !== undefined) {
    checkPasswordRules(patch.password)
    set.passwordHash = await hashPassword(patch.password)
  }

  const losesAdmin =
    existing.role === 'admin' &&
    existing.active &&
    ((set.role !== undefined && set.role !== 'admin') || set.active === false)
  if (losesAdmin) {
    if (id === actingUserId) {
      throw new UserError('You cannot disable or demote your own account. Ask another administrator.')
    }
    if ((await activeAdminCount()) <= 1) {
      throw new UserError('At least one active administrator is required.')
    }
  }

  await coll.updateOne({ id }, { $set: set })
  forgetCachedUser(id)
  const updated = await coll.findOne({ id })
  return toPublic(updated!)
}

// ---------------------------------------------------------------------------
// Own password
// ---------------------------------------------------------------------------

export async function changeOwnPassword(id: string, currentPassword: string, newPassword: string): Promise<void> {
  const coll = await users()
  const doc = await coll.findOne({ id })
  if (!doc || !doc.active) throw new UserError('Your account is not available.')
  if (!(await verifyPassword(String(currentPassword ?? ''), doc.passwordHash))) {
    throw new UserError('Your current password is not correct.')
  }
  checkPasswordRules(newPassword)
  if (newPassword === currentPassword) throw new UserError('Choose a password different from the current one.')
  await coll.updateOne(
    { id },
    { $set: { passwordHash: await hashPassword(newPassword), updatedAt: new Date().toISOString() } },
  )
}
