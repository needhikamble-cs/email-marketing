/**
 * Placeholder syntax is {{Column Name}}.
 *
 * Square brackets are deliberately NOT supported: normal copy contains them
 * ("[sic]", "[see note]") and silently replacing those would corrupt a mail
 * that had already been signed off.
 */

import { RESERVED_PLACEHOLDERS } from './trackingHtml'

const PLACEHOLDER_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g

/** Unique placeholder names, in order of first appearance. */
export function extractPlaceholders(source: string): string[] {
  const seen = new Map<string, string>()
  for (const match of source.matchAll(PLACEHOLDER_PATTERN)) {
    const name = match[1].trim()
    if (!name) continue
    const key = normaliseName(name)
    // {{Unsubscribe URL}} is filled in by the app, not taken from a spreadsheet column.
    if (RESERVED_PLACEHOLDERS.has(key)) continue
    if (!seen.has(key)) seen.set(key, name)
  }
  return [...seen.values()]
}

/**
 * Comparison key for matching a placeholder to a spreadsheet header.
 * "Client Name", "client name" and "Client_Name" all collapse to "clientname".
 */
export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/**
 * Values from Excel are untrusted markup-wise. Client names routinely contain
 * "&" ("Britannia & Co.") which renders as a broken entity in some mail clients
 * if left raw, and a stray "<" would swallow the rest of the paragraph.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch])
}

/** Looks up a value by normalised name, so header casing does not matter. */
function buildLookup(values: Record<string, string>): Map<string, string> {
  const lookup = new Map<string, string>()
  for (const [key, value] of Object.entries(values)) {
    lookup.set(normaliseName(key), value ?? '')
  }
  return lookup
}

export interface MergeResult {
  output: string
  /** Placeholders present in the source that had no value supplied. */
  unresolved: string[]
}

/** Merge into HTML. Substituted values are HTML-escaped. */
export function mergeHtml(html: string, values: Record<string, string>): MergeResult {
  return merge(html, values, true)
}

/** Merge into plain text (subject lines, text bodies). No escaping. */
export function mergeText(text: string, values: Record<string, string>): MergeResult {
  return merge(text, values, false)
}

function merge(source: string, values: Record<string, string>, escape: boolean): MergeResult {
  const lookup = buildLookup(values)
  const unresolved = new Set<string>()

  const output = source.replace(PLACEHOLDER_PATTERN, (whole, rawName: string) => {
    const name = rawName.trim()
    const value = lookup.get(normaliseName(name))
    if (value === undefined && RESERVED_PLACEHOLDERS.has(normaliseName(name))) {
      // App-supplied value not given (e.g. a plain preview): leave it, but do not flag it as missing.
      return whole
    }
    if (value === undefined) {
      unresolved.add(name)
      // Leave the placeholder visible rather than blanking it — a visible
      // {{Client name}} in a preview is caught; a silent empty gap is not.
      return whole
    }
    return escape ? escapeHtml(value) : value
  })

  return { output, unresolved: [...unresolved] }
}
