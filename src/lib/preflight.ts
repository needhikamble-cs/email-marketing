import { extractPlaceholders } from './placeholders'
import type { PreflightIssue } from './types'

/**
 * Checks run against the HTML when it is uploaded, and again immediately before
 * a batch goes out. These exist to catch the mistakes that are only obvious
 * after 400 clients have already received the mail.
 */

export interface PreflightInput {
  html: string
  subject?: string
  /** Placeholder names that have a column mapped to them. */
  mappedPlaceholders?: string[]
}

/** Links in the HTML that click tracking can follow: http(s) links, or a placeholder that a sheet column may fill. */
export function clickableLinkCount(html: string): number {
  const hrefs = [...html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1].trim())
  return hrefs.filter(
    (h) => /^https?:\/\//i.test(h) || (/^\{\{.*\}\}$/.test(h) && !/^\{\{\s*unsubscribe[ _]?url\s*\}\}$/i.test(h)),
  ).length
}

export function runPreflight(input: PreflightInput): PreflightIssue[] {
  const { html, subject, mappedPlaceholders } = input
  const issues: PreflightIssue[] = []

  if (!html.trim()) {
    issues.push({
      id: 'empty-html',
      severity: 'block',
      title: 'The HTML file is empty',
      detail: 'Upload the finished HTML file for this campaign.',
    })
    return issues
  }

  // --- Draft markers -------------------------------------------------------
  // The house template ships with a draft bar and a "delete this block before
  // sending" comment. Sending that to clients is the single most likely and
  // most embarrassing mistake, so it is called out first.
  const draftBanner = /draft\s*[—–-]?\s*for internal review/i.test(html)
  const draftComment = /delete this (one )?block before sending/i.test(html)
  const draftWord = /\bDRAFT BAR\b/i.test(html)

  if (draftBanner || draftComment || draftWord) {
    issues.push({
      id: 'draft-bar',
      severity: 'warn',
      title: 'Draft banner still in the HTML',
      detail:
        'This file still contains the internal draft bar ("Draft — for internal review and ' +
        'sign-off before sending"). Delete that block from the HTML before sending to clients.',
    })
  }

  if (/_DRAFT|\bDRAFT\b/.test(html) && !draftBanner && !draftComment && !draftWord) {
    issues.push({
      id: 'draft-word',
      severity: 'warn',
      title: 'The word "DRAFT" appears in the HTML',
      detail: 'Check that this is intentional and not a leftover review marker.',
    })
  }

  // --- Leftover square-bracket placeholders --------------------------------
  // Old versions of the template used [Client name]. Anything still in square
  // brackets will NOT be merged, because only {{...}} is substituted.
  const bracketMatches = [...html.matchAll(/\[([A-Za-z][A-Za-z0-9 _-]{1,40})\]/g)]
    .map((m) => m[0])
    .filter((token) => !/^\[(sic|\d+|ibid|note)\]$/i.test(token))
  const uniqueBrackets = [...new Set(bracketMatches)]

  if (uniqueBrackets.length > 0) {
    issues.push({
      id: 'square-brackets',
      severity: 'warn',
      title: 'Square-bracket text found — these will NOT be merged',
      detail:
        `Found ${uniqueBrackets.slice(0, 6).join(', ')}` +
        `${uniqueBrackets.length > 6 ? ` and ${uniqueBrackets.length - 6} more` : ''}. ` +
        'This app only merges {{Curly brace}} placeholders. If these were meant to be ' +
        'personalised, change them to double curly braces.',
    })
  }

  // --- Unsubscribe wording -------------------------------------------------
  if (!/unsubscribe|opt[- ]?out|stop receiving|remove me/i.test(html)) {
    issues.push({
      id: 'no-unsubscribe',
      severity: 'warn',
      title: 'No unsubscribe wording in the footer',
      detail:
        'The app adds an "Unsubscribe" link at the bottom of every email automatically. To ' +
        'control where it appears, put {{Unsubscribe URL}} in a link, for example ' +
        '<a href="{{Unsubscribe URL}}">Unsubscribe</a>.',
    })
  }

  // --- Nothing to click ----------------------------------------------------
  // Clicks are only recorded on web links. A mailto:, tel: or #anchor link cannot be tracked,
  // and the unsubscribe link is deliberately not counted as a click.
  const clickable = { length: clickableLinkCount(html) }
  if (html.trim() && clickable.length === 0) {
    issues.push({
      id: 'no-clickable-links',
      severity: 'warn',
      title: 'No web links to click, so clicks cannot be tracked',
      detail:
        'This email has no http or https link other than Unsubscribe. The Clicked count will stay at 0 ' +
        'whatever recipients do. Add at least one real link (your website, a report, a "Contact us" page) ' +
        'if you want click tracking.',
    })
  }

  // --- Broken image sources ------------------------------------------------
  const localImages = [...html.matchAll(/<img[^>]+src\s*=\s*["']([^"']+)["']/gi)]
    .map((m) => m[1])
    .filter((src) => /^(file:|\/\/localhost|https?:\/\/localhost|https?:\/\/127\.)/i.test(src) || !/^https?:|^cid:|^data:/i.test(src))

  if (localImages.length > 0) {
    issues.push({
      id: 'local-images',
      severity: 'warn',
      title: 'Images that will not load for recipients',
      detail:
        `${localImages.length} image source${localImages.length === 1 ? ' is' : 's are'} local or ` +
        `relative (${localImages.slice(0, 3).join(', ')}). Images must be on a public https URL ` +
        'or recipients will see a broken box.',
    })
  }

  // --- Subject -------------------------------------------------------------
  if (subject !== undefined) {
    if (!subject.trim()) {
      issues.push({
        id: 'empty-subject',
        severity: 'block',
        title: 'The subject line is empty',
        detail: 'Enter a subject before sending.',
      })
    } else if (subject.trim().length > 150) {
      issues.push({
        id: 'long-subject',
        severity: 'warn',
        title: 'Very long subject line',
        detail: 'Most inboxes truncate past about 60 characters. Consider shortening it.',
      })
    }

    // A placeholder in the subject that has no mapped column would go out
    // literally as "{{Client name}}" in the inbox list.
    if (mappedPlaceholders) {
      const mapped = new Set(mappedPlaceholders.map((p) => p.toLowerCase()))
      const orphans = extractPlaceholders(subject).filter((p) => !mapped.has(p.toLowerCase()))
      if (orphans.length > 0) {
        issues.push({
          id: 'subject-orphan-placeholder',
          severity: 'block',
          title: 'Subject uses a placeholder with no column',
          detail:
            `${orphans.join(', ')} in the subject ${orphans.length === 1 ? 'has' : 'have'} no ` +
            'column mapped. It would appear literally in the recipient’s inbox.',
        })
      }
    }
  }

  // --- Structural sanity ---------------------------------------------------
  if (!/<html[\s>]/i.test(html) && !/<body[\s>]/i.test(html) && !/<table[\s>]/i.test(html)) {
    issues.push({
      id: 'not-html',
      severity: 'warn',
      title: 'This does not look like an HTML email',
      detail: 'No <html>, <body> or <table> tag was found. Check you uploaded the right file.',
    })
  }

  if (html.length > 102_400) {
    issues.push({
      id: 'large-html',
      severity: 'warn',
      title: 'HTML is over 100 KB',
      detail:
        'Gmail clips messages above roughly 102 KB, hiding the footer behind a ' +
        '"View entire message" link. Consider trimming the HTML.',
    })
  }

  return issues
}

export function hasBlockers(issues: PreflightIssue[]): boolean {
  return issues.some((i) => i.severity === 'block')
}
