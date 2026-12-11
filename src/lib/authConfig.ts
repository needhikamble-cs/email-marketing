/**
 * Auth settings shared by the login setup and the middleware.
 */

/**
 * Development-only escape hatch so the test scripts can call the API without
 * signing in. Ignored in production builds, whatever the env var says.
 */
export function isAuthDisabled(): boolean {
  return process.env.AUTH_DISABLED === 'true' && process.env.NODE_ENV !== 'production'
}

/** Names of required settings that are missing, for a clear message on the login page. */
export function missingAuthSettings(): string[] {
  return ['AUTH_SECRET', 'MONGODB_URI'].filter((name) => !process.env[name]?.trim())
}

/** Paths anyone may open without signing in: login, auth callbacks, tracking and unsubscribe links, and Library images used inside emails. */
export const PUBLIC_PATH_PREFIXES = ['/login', '/admin/login', '/api/auth', '/t/', '/u/', '/p/img/', '/brand/']

/** Pages and APIs only an administrator may use. */
export const ADMIN_PATH_PREFIXES = ['/users', '/api/users']
