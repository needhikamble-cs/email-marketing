import { convert } from 'html-to-text'

/**
 * Every message goes out as multipart/alternative with a text part. Spam
 * filters score HTML-only mail worse, and some corporate clients strip HTML
 * altogether — without a text part those recipients see a blank message.
 */
export function htmlToPlainText(html: string): string {
  return convert(html, {
    wordwrap: 78,
    selectors: [
      // The draft bar and layout scaffolding add nothing to a text reading.
      { selector: 'img', format: 'skip' },
      { selector: 'a', options: { hideLinkHrefIfSameAsText: true, linkBrackets: ['<', '>'] } },
      { selector: 'table', format: 'dataTable' },
      { selector: 'h1', options: { uppercase: false } },
      { selector: 'h2', options: { uppercase: false } },
    ],
    limits: { maxInputLength: 1_000_000 },
  })
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
