import { isBounceConfigured, syncBounces } from './bounces'

/** Checks the bounce mailbox on a timer while the server runs. Safe to call more than once. */
export function startBounceScheduler() {
  const g = globalThis as unknown as { __envirocareBounceTimer?: ReturnType<typeof setInterval> }
  if (g.__envirocareBounceTimer || !isBounceConfigured()) return

  const minutes = Math.max(1, Number(process.env.BOUNCE_POLL_MINUTES) || 15)
  const tick = () => {
    // Errors are stored on the bounce state and shown on the Reports page.
    syncBounces().catch(() => {})
  }
  g.__envirocareBounceTimer = setInterval(tick, minutes * 60_000)
  g.__envirocareBounceTimer.unref?.()
  // First check shortly after start, so a restart does not leave a long gap.
  setTimeout(tick, 30_000).unref?.()
}
