import { normaliseName } from './placeholders'
import type { RowIssue, ValidatedRow, ValidationSummary } from './types'

/** Placeholder name -> spreadsheet header name. */
export type ColumnMapping = Record<string, string>

export interface AutoMapResult {
  mapping: ColumnMapping
  /** Placeholders with no obvious column — the user picks these manually. */
  unmatched: string[]
  /** Best guess at the recipient address column, or '' if none looked right. */
  emailColumn: string
}

const EMAIL_HEADER_PATTERN = /^(e-?mail|e-?mail\s*(id|address)?|mail\s*id|recipient|to)$/i

/**
 * Matches placeholders to headers on normalised names, and takes a first guess
 * at the recipient column. Everything is shown on a review screen afterwards —
 * this only saves clicks, it never decides silently.
 */
export function autoMap(placeholders: string[], headers: string[]): AutoMapResult {
  const byNormalised = new Map<string, string>()
  for (const header of headers) {
    const key = normaliseName(header)
    if (!byNormalised.has(key)) byNormalised.set(key, header)
  }

  const mapping: ColumnMapping = {}
  const unmatched: string[] = []

  for (const placeholder of placeholders) {
    const header = byNormalised.get(normaliseName(placeholder))
    if (header) mapping[placeholder] = header
    else unmatched.push(placeholder)
  }

  // Prefer an exact "Email"-style header; fall back to anything containing "mail".
  const exact = headers.find((h) => EMAIL_HEADER_PATTERN.test(h.trim()))
  const loose = headers.find((h) => /mail/i.test(h))
  const emailColumn = exact ?? loose ?? ''

  return { mapping, unmatched, emailColumn }
}

/**
 * Deliberately permissive. The aim is to catch typos and stray text, not to
 * enforce RFC 5322 — a false rejection of a valid client address is worse than
 * letting the SMTP server make the final call.
 */
export function isValidEmail(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 254) return false
  if (/\s/.test(trimmed)) return false
  const parts = trimmed.split('@')
  if (parts.length !== 2) return false
  const [local, domain] = parts
  if (!local || !domain) return false
  if (!domain.includes('.')) return false
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false
  return /^[^@]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(trimmed)
}

export interface ValidateOptions {
  rows: Record<string, string>[]
  placeholders: string[]
  mapping: ColumnMapping
  emailColumn: string
  /** Lowercased addresses that must never be sent to. */
  suppressed: Set<string>
  /**
   * Repeat addresses are skipped by default so no client gets the same mail
   * twice. Turn this on to send anyway — needed when several test rows all
   * point at your own address.
   */
  allowDuplicates?: boolean
}

export interface ValidationResult {
  rows: ValidatedRow[]
  summary: ValidationSummary
  /** Problems that stop the send entirely, phrased for the user. */
  blockers: string[]
}

export function validateRows(options: ValidateOptions): ValidationResult {
  const { rows, placeholders, mapping, emailColumn, suppressed, allowDuplicates = false } = options

  const blockers: string[] = []
  const unmapped = placeholders.filter((p) => !mapping[p])
  if (unmapped.length > 0) {
    blockers.push(
      `${unmapped.length} placeholder${unmapped.length === 1 ? '' : 's'} still ` +
        `unmapped: ${unmapped.join(', ')}`,
    )
  }
  if (!emailColumn) blockers.push('No recipient email column has been chosen.')

  const seenEmails = new Set<string>()
  const validated: ValidatedRow[] = []

  let duplicates = 0
  let missingValues = 0
  let suppressedCount = 0

  rows.forEach((row, index) => {
    const issues: RowIssue[] = []
    const email = (emailColumn ? (row[emailColumn] ?? '') : '').trim()
    const lowerEmail = email.toLowerCase()

    if (!email) {
      issues.push({ kind: 'blank-email', message: 'No email address in this row.' })
    } else if (!isValidEmail(email)) {
      issues.push({ kind: 'invalid-email', message: `"${email}" is not a valid email address.` })
    }

    let isDuplicate = false
    if (email && isValidEmail(email)) {
      if (seenEmails.has(lowerEmail)) {
        isDuplicate = true
        duplicates += 1
        issues.push({
          kind: 'duplicate-email',
          message: allowDuplicates
            ? 'This address already appears earlier in the sheet — it will receive another copy.'
            : 'This address already appears earlier in the sheet.',
        })
      } else {
        seenEmails.add(lowerEmail)
      }
    }

    const isSuppressed = Boolean(email) && suppressed.has(lowerEmail)
    if (isSuppressed) {
      suppressedCount += 1
      issues.push({ kind: 'suppressed', message: 'This address is on the do-not-send list.' })
    }

    // Collect the merge values under the placeholder names the template uses.
    const values: Record<string, string> = {}
    for (const placeholder of placeholders) {
      const header = mapping[placeholder]
      const value = header ? (row[header] ?? '').trim() : ''
      values[placeholder] = value
      if (header && !value) {
        missingValues += 1
        issues.push({
          kind: 'missing-value',
          field: placeholder,
          message: `"${placeholder}" is blank in this row.`,
        })
      }
    }

    // A blank merge value is a warning, not a blocker — sometimes a blank is
    // intentional. A bad address always stops the row; a duplicate stops it
    // unless the user has explicitly allowed repeats.
    const hardFail =
      issues.some((i) => i.kind === 'blank-email' || i.kind === 'invalid-email') ||
      (isDuplicate && !allowDuplicates)

    validated.push({
      rowNumber: index + 1,
      email,
      values,
      issues,
      sendable: !hardFail && !isSuppressed,
      suppressed: isSuppressed,
    })
  })

  const sendable = validated.filter((r) => r.sendable).length
  if (rows.length > 0 && sendable === 0 && blockers.length === 0) {
    blockers.push('No row in this sheet can be sent. Check the email column and the addresses in it.')
  }

  return {
    rows: validated,
    summary: {
      total: rows.length,
      sendable,
      blocked: validated.filter((r) => !r.sendable && !r.suppressed).length,
      suppressed: suppressedCount,
      duplicates,
      missingValues,
    },
    blockers,
  }
}
