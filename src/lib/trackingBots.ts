/**
 * Tells automatic fetches (mail scanners, link checkers, crawlers) from real
 * mail clients, by the User-Agent. Pure text matching, no imports.
 *
 * Best effort only. Some scanners and Apple Mail Privacy Protection look like
 * ordinary browsers and cannot be told apart, so "opened" is still not proof a
 * person read the email. What this does is stop the obvious machines from
 * inflating opens and clicks. A request with NO User-Agent is treated as a machine.
 */
const MACHINE =
  /\bbot\b|bot[\/;) ]|crawl|spider|scanner|\bscan\b|preview|headless|python|curl\/|wget|go-http|java\/|okhttp|libwww|httpclient|node-fetch|undici|axios|postman|slurp|facebookexternalhit|mimecast|proofpoint|barracuda|symantec|trend ?micro|forcepoint|zscaler|sophos|safelinks|urldefense|checkpoint|fireeye|virustotal|appengine-google/i

export function isLikelyScanner(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? '').trim()
  if (!ua) return true
  return MACHINE.test(ua)
}
