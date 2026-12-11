/** Shared shapes used by both the API routes and the client components. */

export interface SenderProfile {
  id: string
  label: string
  fromName: string
  fromEmail: string
  replyTo: string
  host: string
  port: number
  /** true = implicit TLS on connect (port 465); false = STARTTLS (port 587). */
  secure: boolean
  authUser: string
  createdAt: string
  updatedAt: string
}

/** What is actually stored in the profiles collection. Never sent to the browser. */
export interface StoredSenderProfile extends SenderProfile {
  passwordEnc: string
}

export interface SavedTemplate {
  id: string
  name: string
  /** Default subject line, with optional {{placeholders}}. Empty for older templates. */
  subject: string
  /** 'blocks' = built in the visual editor; 'html' = uploaded or hand-written HTML. */
  mode: 'blocks' | 'html'
  filename: string
  /** Gallery category. Missing on templates saved before categories existed. */
  category?: string
  placeholders: string[]
  sizeBytes: number
  createdAt: string
  updatedAt: string
  /** Same as updatedAt. Kept so existing screens that sort or show "saved" keep working. */
  savedAt: string
}

export type PreflightSeverity = 'block' | 'warn'

export interface PreflightIssue {
  id: string
  severity: PreflightSeverity
  title: string
  detail: string
}

export interface SheetData {
  sheetNames: string[]
  activeSheet: string
  headers: string[]
  rows: Record<string, string>[]
  /** Rows dropped because every cell was empty. */
  blankRowsSkipped: number
}

export type RowIssueKind =
  | 'missing-value'
  | 'invalid-email'
  | 'blank-email'
  | 'duplicate-email'
  | 'suppressed'

export interface RowIssue {
  kind: RowIssueKind
  field?: string
  message: string
}

export interface ValidatedRow {
  /** 1-based index as the user sees it in Excel (excluding the header row). */
  rowNumber: number
  email: string
  values: Record<string, string>
  issues: RowIssue[]
  /** false when a hard problem means this row cannot be sent. */
  sendable: boolean
  /** true when the address is on the suppression list. */
  suppressed: boolean
}

export interface ValidationSummary {
  total: number
  sendable: number
  blocked: number
  suppressed: number
  duplicates: number
  missingValues: number
}

export interface CampaignAttachment {
  filename: string
  storedAs: string
  sizeBytes: number
  contentType: string
}

export type RecipientStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'

export interface RecipientResult {
  rowNumber: number
  email: string
  status: RecipientStatus
  attempts: number
  messageId?: string
  error?: string
  sentAt?: string
}

export type RunStatus = 'running' | 'paused' | 'stopping' | 'stopped' | 'completed' | 'failed'

export interface RunProgress {
  runId: string
  campaignName: string
  status: RunStatus
  total: number
  processed: number
  sent: number
  failed: number
  skipped: number
  ratePerMinute: number
  startedAt: string
  finishedAt?: string
  /** Address currently being sent to, for the live progress line. */
  current?: string
  /** Populated when the whole run aborts (e.g. auth failure on the first send). */
  fatalError?: string
}

export interface RunSnapshot extends RunProgress {
  results: RecipientResult[]
  resultsCsv?: string
  failuresCsv?: string
}
