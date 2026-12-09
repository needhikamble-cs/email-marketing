import type { ColumnMapping } from '@/lib/mapping'
import type {
  CampaignAttachment,
  PreflightIssue,
  SenderProfile,
  ValidationSummary,
  ValidatedRow,
} from '@/lib/types'

/**
 * The whole campaign lives in one object in the browser until the moment
 * "Send" is pressed, at which point it is posted to the server. Nothing is
 * persisted mid-build — an accidental refresh loses the draft, which is a
 * deliberate trade against leaving client lists lying around on disk.
 */
export interface CampaignState {
  profileId: string
  campaignName: string

  html: string
  htmlFilename: string
  placeholders: string[]

  /** Set when the recipients came from a saved contact list. */
  listId: string
  /** Set when the recipients were picked by category. Rows are rebuilt from these each time. */
  categoryIds: string[]
  sheetFilename: string
  sheetNames: string[]
  activeSheet: string
  headers: string[]
  rows: Record<string, string>[]
  mapping: ColumnMapping
  emailColumn: string
  /** Off by default so no client receives the same mail twice. */
  allowDuplicates: boolean

  subject: string
  replyTo: string
  attachments: CampaignAttachment[]

  ratePerMinute: number
  maxRetries: number
  /** Open pixel + click rewriting. The unsubscribe link is always added. */
  trackEngagement: boolean
}

export const EMPTY_CAMPAIGN: CampaignState = {
  profileId: '',
  campaignName: '',
  html: '',
  htmlFilename: '',
  placeholders: [],
  listId: '',
  categoryIds: [],
  sheetFilename: '',
  sheetNames: [],
  activeSheet: '',
  headers: [],
  rows: [],
  mapping: {},
  emailColumn: '',
  allowDuplicates: false,
  subject: '',
  replyTo: '',
  attachments: [],
  ratePerMinute: 25,
  maxRetries: 2,
  trackEngagement: true,
}

export interface ValidationState {
  rows: ValidatedRow[]
  summary: ValidationSummary
  blockers: string[]
  issues: PreflightIssue[]
}

export interface StepProps {
  campaign: CampaignState
  update: (patch: Partial<CampaignState>) => void
  profiles: SenderProfile[]
  validation: ValidationState | null
}

/** Human-friendly file size for the attachment and template lists. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Rough wall-clock estimate for the confirmation dialog. */
export function estimateDuration(count: number, ratePerMinute: number): string {
  if (count === 0) return '—'
  const minutes = count / Math.max(1, ratePerMinute)
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `about ${Math.ceil(minutes)} minutes`
  const hours = Math.floor(minutes / 60)
  const rest = Math.ceil(minutes % 60)
  return `about ${hours} hour${hours === 1 ? '' : 's'}${rest ? ` ${rest} min` : ''}`
}
