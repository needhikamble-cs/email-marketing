/** Filename helpers. (Storage itself moved from data/ to MongoDB — see db.ts.) */

/** Characters Windows will not accept in a filename. */
const RESERVED_FILENAME_CHARS = new Set(['<', '>', ':', '"', '/', '?', '*', '|', String.fromCharCode(92)])

/**
 * Removes characters that are illegal in Windows filenames. Spaces, hyphens and
 * underscores are preserved so saved template names stay readable.
 */
export function sanitiseFilename(name: string, fallback = 'file'): string {
  const cleaned = Array.from(name)
    .filter((ch) => !RESERVED_FILENAME_CHARS.has(ch) && ch.charCodeAt(0) > 31)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '')
    .slice(0, 120)
    .trim()
  return cleaned || fallback
}
