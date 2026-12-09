import crypto from 'node:crypto'

/**
 * Sender-profile passwords are stored in the database, so they are encrypted at rest
 * with AES-256-GCM. The key is derived from APP_SECRET in .env.local.
 *
 * This protects against someone reading the profiles collection — it does not
 * protect against someone who can also read .env.local. For a single-user
 * local app that is the right trade-off; a shared server would need a real
 * secret store.
 */

const ALGORITHM = 'aes-256-gcm'
const KEY_LENGTH = 32
const IV_LENGTH = 12
// Fixed salt: the app has one key, not one key per record, so a per-record salt
// would buy nothing and would have to be stored alongside the ciphertext anyway.
const SALT = 'envirocare-email-campaign-v1'

let cachedKey: Buffer | null = null

export class MissingAppSecretError extends Error {
  constructor() {
    super(
      'APP_SECRET is not set in .env.local. Generate one with:\n' +
        '  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"\n' +
        'then add it to .env.local and restart the app.',
    )
    this.name = 'MissingAppSecretError'
  }
}

export function hasAppSecret(): boolean {
  return Boolean(process.env.APP_SECRET && process.env.APP_SECRET.trim().length >= 16)
}

function getKey(): Buffer {
  if (cachedKey) return cachedKey
  const secret = process.env.APP_SECRET?.trim()
  if (!secret || secret.length < 16) throw new MissingAppSecretError()
  cachedKey = crypto.scryptSync(secret, SALT, KEY_LENGTH)
  return cachedKey
}

/** Returns "iv:authTag:ciphertext", all base64. */
export function encrypt(plaintext: string): string {
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return [iv.toString('base64'), authTag.toString('base64'), encrypted.toString('base64')].join(':')
}

/**
 * Reverses `encrypt`. Throws if APP_SECRET has changed since the value was
 * written — the caller should surface that as "re-enter the password".
 */
export function decrypt(payload: string): string {
  const parts = payload.split(':')
  if (parts.length !== 3) throw new Error('Stored password is malformed')
  const [ivB64, tagB64, dataB64] = parts
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}

/**
 * Wraps `decrypt` with the most likely cause of failure spelled out, since the
 * raw GCM error ("Unsupported state or unable to authenticate data") tells the
 * user nothing useful.
 */
export function decryptPassword(payload: string, profileLabel: string): string {
  try {
    return decrypt(payload)
  } catch (err) {
    if (err instanceof MissingAppSecretError) throw err
    throw new Error(
      `Could not decrypt the saved password for "${profileLabel}". ` +
        'This usually means APP_SECRET in .env.local was changed or regenerated. ' +
        'Open Settings and re-enter the app password for this profile.',
    )
  }
}
