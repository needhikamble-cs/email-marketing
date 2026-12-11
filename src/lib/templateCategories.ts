/**
 * Gallery categories for email templates. This file is safe to import from the browser.
 * The categories people can use live in the database (see templateCategoriesDb.ts); the four
 * below are only what a new installation starts with.
 */
export const DEFAULT_TEMPLATE_CATEGORIES = ['Marketing', 'Newsletter', 'Events', 'Announcements'] as const
export type TemplateCategory = string
export const UNCATEGORISED_TEMPLATE = 'Uncategorised'
export const MAX_CATEGORY_NAME = 40

export interface TemplateCategoryInfo {
  id: string
  name: string
  /** How many saved templates use it. */
  count: number
  createdAt: string
}

export type CategoryTone = 'green' | 'blue' | 'violet' | 'amber' | 'grey'
const TONES: CategoryTone[] = ['green', 'blue', 'violet', 'amber']
const FIXED: Record<string, CategoryTone> = { Marketing: 'green', Newsletter: 'blue', Events: 'violet', Announcements: 'amber' }

/** A steady colour per category name, so a chip looks the same everywhere. */
export function categoryTone(name?: string | null): CategoryTone {
  if (!name || name === UNCATEGORISED_TEMPLATE) return 'grey'
  if (FIXED[name]) return FIXED[name]
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return TONES[h % TONES.length]
}
