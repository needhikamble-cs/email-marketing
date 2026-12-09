/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startBounceScheduler } = await import('./lib/bounceScheduler')
    startBounceScheduler()
    // Create the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD if there are no users yet.
    const { isDbConfigured } = await import('./lib/db')
    if (isDbConfigured()) {
      const { ensureFirstAdmin } = await import('./lib/users')
      void ensureFirstAdmin().catch((err) => console.error('[users] first-admin check failed:', err))
    }
  }
}
