import { htmlToPlainText } from './htmlText'
import { mergeHtml, mergeText } from './placeholders'
import {
  defaultUnsubscribeFooter,
  injectFooter,
  injectPixel,
  rewriteLinks,
  usesUnsubscribePlaceholder,
} from './trackingHtml'
import { encodeUrl, signUrl } from './trackingSign'

export interface BuiltMessage {
  html: string
  text: string
  subject: string
  headers: Record<string, string>
}

/**
 * Builds the final message for ONE recipient: merge values, make sure there is
 * an unsubscribe link, add click and open tracking (when on), and set the
 * List-Unsubscribe headers that mail clients show as their own "Unsubscribe" button.
 */
export function buildMessage(opts: {
  html: string
  subject: string
  values: Record<string, string>
  token: string
  base: string
  track: boolean
  subjectPrefix?: string
}): BuiltMessage {
  const { base, token } = opts
  const unsubscribeUrl = `${base}/u/${token}`
  const values = { ...opts.values, unsubscribe_url: unsubscribeUrl }

  const merged = mergeHtml(opts.html, values).output
  const withFooter = usesUnsubscribePlaceholder(opts.html)
    ? merged
    : injectFooter(merged, defaultUnsubscribeFooter(unsubscribeUrl))

  // The plain-text part is made BEFORE tracking so its links stay readable.
  const text = htmlToPlainText(withFooter)

  let html = withFooter
  if (opts.track) {
    html = rewriteLinks(html, (url) =>
      url.startsWith(`${base}/u/`) ? null : `${base}/t/click/${token}?u=${encodeUrl(url)}&s=${signUrl(token, url)}`,
    )
    html = injectPixel(html, `${base}/t/open/${token}.gif`)
  }

  return {
    html,
    text,
    subject: (opts.subjectPrefix ?? '') + mergeText(opts.subject, values).output,
    headers: {
      // One-click unsubscribe (RFC 8058): Gmail and Outlook POST to this URL themselves.
      'List-Unsubscribe': `<${base}/u/${token}/confirm>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      // Lets us match a bounce email back to this recipient when it quotes the headers.
      'X-Envirocare-Msg': token,
    },
  }
}
