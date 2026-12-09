/**
 * Pure helpers that add tracking to one recipient's finished HTML: click
 * rewriting, the open pixel and the unsubscribe footer. No imports, so they run
 * the same on the server and in the offline test.
 */

/** Placeholder names (normalised: lower-case, letters and digits only) the app fills itself. */
export const RESERVED_PLACEHOLDERS = new Set(['unsubscribeurl', 'unsubscribelink'])

const PLACEHOLDER = /\{\{\s*([^{}]+?)\s*\}\}/g
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export function usesUnsubscribePlaceholder(html: string): boolean {
  for (const m of html.matchAll(PLACEHOLDER)) if (RESERVED_PLACEHOLDERS.has(norm(m[1]))) return true
  return false
}

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;')

/**
 * Rewrites every http(s) link in an <a href>. `make` gets the real URL and
 * returns the tracked one, or null to leave that link alone. mailto:, tel:,
 * #anchors and anything without an http(s) scheme are never touched.
 */
export function rewriteLinks(html: string, make: (url: string) => string | null): string {
  return html.replace(/(<a\b[^>]*?\shref\s*=\s*)(["'])([^"']*?)\2/gi, (whole, pre: string, q: string, href: string) => {
    const url = decodeEntities(href.trim())
    if (!/^https?:\/\//i.test(url)) return whole
    const out = make(url)
    return out ? `${pre}${q}${escapeAttr(out)}${q}` : whole
  })
}

function insertBeforeBodyEnd(html: string, fragment: string): string {
  const i = html.toLowerCase().lastIndexOf('</body>')
  return i === -1 ? html + fragment : html.slice(0, i) + fragment + html.slice(i)
}

export function injectPixel(html: string, pixelUrl: string): string {
  const tag = `<img src="${escapeAttr(pixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0;">`
  return insertBeforeBodyEnd(html, tag)
}

export function defaultUnsubscribeFooter(url: string): string {
  const u = escapeAttr(url)
  return (
    '<div style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6b7280;padding:16px;">' +
    'You are receiving this email because you are a client of Envirocare Labs. ' +
    `<a href="${u}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>` +
    '</div>'
  )
}

export function injectFooter(html: string, footerHtml: string): string {
  return insertBeforeBodyEnd(html, footerHtml)
}
