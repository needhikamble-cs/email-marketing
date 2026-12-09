import crypto from 'node:crypto'
import { ObjectId } from 'mongodb'
import type { Transporter } from 'nodemailer'

import { markCampaignFinished } from './campaigns'
import { ResultsCsvWriter, stamp, writeFailuresCsv } from './csvLog'
import { htmlToPlainText } from './htmlText'
import { insertMessages, markMessageFailed, markMessageSent, type MessageDoc } from './messages'
import {
  createTransport,
  describeSendError,
  isFatalAuthError,
  isTransientError,
} from './mailer'
import { attachmentBucket } from './db'
import { mergeHtml, mergeText } from './placeholders'
import { buildMessage } from './tracking'
import { newToken, publicBaseUrl } from './trackingSign'
import { getProfileWithPassword } from './profiles'
import type {
  CampaignAttachment,
  RecipientResult,
  RunProgress,
  RunSnapshot,
  RunStatus,
  ValidatedRow,
} from './types'

/**
 * The send engine.
 *
 * Live run state lives in a map in this one Node process, so the app must run as
 * a single always-on instance (not serverless). A dev-server hot reload clears
 * in-flight state — the rows in Mongo (run_results) are the durable record.
 */

export interface StartRunInput {
  /** The campaign record this run belongs to, so its status and counts stay in step. */
  campaignId?: string
  profileId: string
  campaignName: string
  subject: string
  html: string
  replyTo?: string
  rows: ValidatedRow[]
  /** Original spreadsheet rows and headers, for the failures CSV. */
  originalHeaders: string[]
  originalRows: Record<string, string>[]
  attachments: CampaignAttachment[]
  ratePerMinute: number
  maxRetries: number
  /** Add the open pixel and rewrite links for click tracking. The unsubscribe link is always added. */
  trackEngagement: boolean
}

type Listener = (snapshot: RunProgress) => void

interface RunState {
  progress: RunProgress
  results: RecipientResult[]
  listeners: Set<Listener>
  /** Flipped by the control endpoint; the loop reads it between messages. */
  command: 'run' | 'pause' | 'stop'
  resultsCsv?: string
  failuresCsv?: string
  done: Promise<void>
}

/*
 * Held on globalThis, not in a plain module-level const.
 *
 * Next.js bundles each route handler separately and reloads modules on every
 * edit in dev, so a module-level Map is NOT shared between /api/send/start and
 * /api/send/control — the control endpoint would report "run not found" for a
 * run that is actively sending. globalThis survives both.
 */
const globalForRuns = globalThis as unknown as { __envirocareRuns?: Map<string, RunState> }
const runs: Map<string, RunState> = globalForRuns.__envirocareRuns ?? new Map()
globalForRuns.__envirocareRuns = runs

export function getRun(runId: string): RunSnapshot | null {
  const state = runs.get(runId)
  if (!state) return null
  return {
    ...state.progress,
    results: state.results,
    resultsCsv: state.resultsCsv,
    failuresCsv: state.failuresCsv,
  }
}

export function getActiveRunId(): string | null {
  for (const [id, state] of runs) {
    if (state.progress.status === 'running' || state.progress.status === 'paused') return id
  }
  return null
}

export function subscribe(runId: string, listener: Listener): () => void {
  const state = runs.get(runId)
  if (!state) return () => {}
  state.listeners.add(listener)
  return () => state.listeners.delete(listener)
}

function emit(state: RunState): void {
  const snapshot = { ...state.progress }
  for (const listener of state.listeners) {
    try {
      listener(snapshot)
    } catch {
      // A dead SSE connection must not take the send loop down with it.
    }
  }
}

export type ControlAction = 'pause' | 'resume' | 'stop'

export function control(runId: string, action: ControlAction): RunProgress | null {
  const state = runs.get(runId)
  if (!state) return null
  const { status } = state.progress

  if (status === 'completed' || status === 'stopped' || status === 'failed') {
    return state.progress
  }

  if (action === 'pause' && status === 'running') {
    state.command = 'pause'
    state.progress.status = 'paused'
  } else if (action === 'resume' && status === 'paused') {
    state.command = 'run'
    state.progress.status = 'running'
  } else if (action === 'stop') {
    state.command = 'stop'
    // The in-flight message is allowed to finish; nothing is killed mid-send.
    state.progress.status = 'stopping'
  }

  emit(state)
  return state.progress
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Resolves uploaded attachment files into the shape nodemailer expects. */
async function buildAttachments(attachments: CampaignAttachment[]) {
  if (attachments.length === 0) return []
  const bucket = await attachmentBucket()
  return Promise.all(
    attachments.map(async (att) => {
      const chunks: Buffer[] = []
      for await (const chunk of bucket.openDownloadStream(new ObjectId(att.storedAs))) {
        chunks.push(chunk as Buffer)
      }
      return {
        filename: att.filename,
        content: Buffer.concat(chunks),
        contentType: att.contentType || undefined,
      }
    }),
  )
}

export async function startRun(input: StartRunInput): Promise<{ runId: string }> {
  const active = getActiveRunId()
  if (active) {
    throw new Error(
      'A send is already in progress. Wait for it to finish, or stop it, before starting another.',
    )
  }

  const { profile, password } = await getProfileWithPassword(input.profileId)

  const runId = `run-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto
    .randomBytes(3)
    .toString('hex')}`

  const queue = input.rows.filter((r) => r.sendable)
  const skipped = input.rows.filter((r) => !r.sendable)

  const progress: RunProgress = {
    runId,
    campaignName: input.campaignName,
    status: 'running',
    total: queue.length,
    processed: 0,
    sent: 0,
    failed: 0,
    skipped: skipped.length,
    ratePerMinute: input.ratePerMinute,
    startedAt: new Date().toISOString(),
  }

  const state: RunState = {
    progress,
    results: [],
    listeners: new Set(),
    command: 'run',
    done: Promise.resolve(),
  }
  runs.set(runId, state)

  state.done = execute(state, input, profile, password, queue, skipped)
  // Failures inside the loop are recorded on the run itself; nothing should
  // reach here, but an unhandled rejection would crash the dev server.
  state.done.catch(() => {})

  return { runId }
}

async function execute(
  state: RunState,
  input: StartRunInput,
  profile: Awaited<ReturnType<typeof getProfileWithPassword>>['profile'],
  password: string,
  queue: ValidatedRow[],
  skippedRows: ValidatedRow[],
): Promise<void> {
  const { progress } = state
  const writer = new ResultsCsvWriter(progress.runId, input.campaignName, input.campaignId)
  const failedForCsv: { row: Record<string, string>; error: string }[] = []

  const base = publicBaseUrl()
  if (!base) throw new Error('PUBLIC_BASE_URL is not set, so unsubscribe links cannot be built.')

  const skippedDocs: MessageDoc[] = []

  // Record the skipped rows first so the log accounts for every row in the sheet.
  for (const row of skippedRows) {
    const reason = row.issues.map((i) => i.message).join(' ')
    const result: RecipientResult = {
      rowNumber: row.rowNumber,
      email: row.email,
      status: 'skipped',
      attempts: 0,
      error: reason,
      sentAt: stamp(),
    }
    state.results.push(result)
    writer.append(result)
    skippedDocs.push({
      token: newToken(),
      campaignId: input.campaignId,
      campaignName: input.campaignName,
      runId: progress.runId,
      rowNumber: row.rowNumber,
      email: row.email,
      status: 'skipped',
      error: reason,
      createdAt: new Date(),
      openCount: 0,
      clickCount: 0,
    })
  }
  await insertMessages(skippedDocs)

  let transporter: Transporter | null = null
  const delayMs = Math.max(0, Math.round(60_000 / Math.max(1, input.ratePerMinute)))

  try {
    transporter = createTransport(profile, password, { pooled: true })
    const attachments = await buildAttachments(input.attachments)

    for (const row of queue) {
      // --- honour pause / stop between messages ---------------------------
      while (state.command === 'pause') {
        await sleep(400)
      }
      if (state.command === 'stop') break

      progress.current = row.email
      emit(state)

      // Record the recipient BEFORE sending: its token must already exist when the
      // person clicks the unsubscribe link in the mail they are about to receive.
      const token = newToken()
      await insertMessages([
        {
          token,
          campaignId: input.campaignId,
          campaignName: input.campaignName,
          runId: progress.runId,
          rowNumber: row.rowNumber,
          email: row.email,
          status: 'pending',
          createdAt: new Date(),
          openCount: 0,
          clickCount: 0,
        },
      ])
      const built = buildMessage({
        html: input.html,
        subject: input.subject,
        values: row.values,
        token,
        base,
        track: input.trackEngagement,
      })

      const result: RecipientResult = {
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'sending',
        attempts: 0,
      }

      let lastError = ''
      for (let attempt = 1; attempt <= input.maxRetries + 1; attempt += 1) {
        result.attempts = attempt
        try {
          const info = await transporter.sendMail({
            from: { name: profile.fromName || profile.fromEmail, address: profile.fromEmail },
            to: row.email,
            replyTo: input.replyTo || profile.replyTo || undefined,
            subject: built.subject,
            html: built.html,
            text: built.text,
            headers: built.headers,
            // Ask the mail system for delivery-status notifications (success, failure, delay).
            // They arrive in the sending mailbox and are read by the bounce reader; a success
            // notice is what lets a message be called "Delivered". If the server does not
            // support DSN the request is simply not sent, and the message stays "Accepted".
            ...dsnOptions(token, row.email),
            attachments,
          })
          result.status = 'sent'
          result.messageId = info.messageId
          await markMessageSent(token, info.messageId, new Date()).catch(() => {})
          result.sentAt = stamp()
          lastError = ''
          break
        } catch (err) {
          lastError = describeSendError(err)

          // Bad credentials will fail identically for every remaining row.
          // Stopping immediately beats generating 400 identical failures.
          if (isFatalAuthError(err)) {
            progress.fatalError =
              `Authentication failed: ${lastError}. The run was stopped before further ` +
              'attempts. Check the sender profile password in Settings.'
            result.status = 'failed'
            result.error = lastError
            result.sentAt = stamp()
            await markMessageFailed(token, lastError).catch(() => {})
            state.results.push(result)
            writer.append(result)
            progress.processed += 1
            progress.failed += 1
            failedForCsv.push({
              row: input.originalRows[row.rowNumber - 1] ?? {},
              error: lastError,
            })
            throw new FatalRunError(progress.fatalError)
          }

          const willRetry = attempt <= input.maxRetries && isTransientError(err)
          if (!willRetry) {
            result.status = 'failed'
            result.error = lastError
            result.sentAt = stamp()
            break
          }
          // Back off before retrying: 2s, then 6s.
          await sleep(attempt * 2000 + 2000)
        }
      }

      if (result.status === 'sending') {
        result.status = 'failed'
        result.error = lastError || 'Unknown error'
        result.sentAt = stamp()
      }
      if (result.status === 'failed') await markMessageFailed(token, result.error ?? 'Unknown error').catch(() => {})

      state.results.push(result)
      writer.append(result)
      progress.processed += 1
      if (result.status === 'sent') progress.sent += 1
      else {
        progress.failed += 1
        failedForCsv.push({
          row: input.originalRows[row.rowNumber - 1] ?? {},
          error: result.error ?? 'Unknown error',
        })
      }
      emit(state)

      if (delayMs > 0 && progress.processed < queue.length) await sleep(delayMs)
    }

    progress.status = finalStatus(state.command)
  } catch (err) {
    progress.status = 'failed'
    if (!progress.fatalError) {
      progress.fatalError = err instanceof Error ? err.message : String(err)
    }
  } finally {
    transporter?.close()
    progress.current = undefined
    progress.finishedAt = new Date().toISOString()

    if (input.campaignId) {
      // The campaign list must not show a finished run as still sending.
      await markCampaignFinished(input.campaignId, progress).catch(() => {})
    }

    try {
      await writer.close()
      state.resultsCsv = writer.filename
      if (failedForCsv.length > 0) {
        state.failuresCsv = await writeFailuresCsv(
          progress.runId,
          input.campaignName,
          input.originalHeaders,
          failedForCsv,
        )
      }
    } catch {
      // The in-memory results are still available in the UI even if the CSV
      // could not be finalised.
    }

    emit(state)
  }
}

function finalStatus(command: RunState['command']): RunStatus {
  return command === 'stop' ? 'stopped' : 'completed'
}

/**
 * nodemailer supports a `dsn` mail option but its type definitions leave it out.
 * `id` becomes the SMTP envelope id, which delivery receipts repeat back to us.
 */
function dsnOptions(token: string, recipient: string): object {
  return { dsn: { id: token, return: 'headers', notify: ['success', 'failure', 'delay'], recipient } }
}

class FatalRunError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FatalRunError'
  }
}

/** Sends a single message immediately, outside the batch machinery. */
export async function sendTestEmail(options: {
  profileId: string
  to: string
  subject: string
  html: string
  values: Record<string, string>
  replyTo?: string
  attachments: CampaignAttachment[]
}): Promise<{ messageId: string }> {
  const { profile, password } = await getProfileWithPassword(options.profileId)
  const transporter = createTransport(profile, password)

  try {
    // Test mails get the unsubscribe footer (so you see what clients see) but no tracking.
    const built = buildMessage({
      html: options.html,
      subject: options.subject,
      values: options.values,
      token: 'test-preview',
      base: publicBaseUrl() || 'https://example.invalid',
      track: false,
      subjectPrefix: '[TEST] ',
    })
    const info = await transporter.sendMail({
      from: { name: profile.fromName || profile.fromEmail, address: profile.fromEmail },
      to: options.to,
      replyTo: options.replyTo || profile.replyTo || undefined,
      subject: built.subject,
      html: built.html,
      text: built.text,
      attachments: await buildAttachments(options.attachments),
    })
    return { messageId: info.messageId }
  } finally {
    transporter.close()
  }
}
