import { col } from './db'
import { sanitiseFilename } from './paths'
import { formatStamp } from './suppression'
import type { RecipientResult } from './types'

/**
 * Each result is inserted into `run_results` as the message is sent, not at
 * the end, so if the server dies halfway through a 400-client batch the record
 * of what already went out survives. When the run finishes, the results CSV
 * (and a failures CSV, if needed) are stored in `run_logs` for download.
 *
 * CSVs are UTF-8 with a BOM so Excel renders ₹ and accented characters
 * correctly on a double-click instead of showing mojibake.
 */

export interface RunLogDoc {
  name: string
  runId: string
  kind: 'results' | 'failures'
  csv: string
  sizeBytes: number
  modifiedAt: string
}

const BOM = '﻿'

export function csvField(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function csvRow(fields: unknown[]): string {
  return fields.map(csvField).join(',') + '\r\n'
}

const RESULT_HEADERS = [
  'Row',
  'Email',
  'Status',
  'Attempts',
  'Message ID',
  'Error',
  'Sent At',
]

export class ResultsCsvWriter {
  readonly filename: string

  private readonly rows: RecipientResult[] = []

  /** Inserts are chained so they land in order and close() can wait for the last one. */
  private pending: Promise<unknown> = Promise.resolve()

  private seq = 0

  constructor(
    private readonly runId: string,
    private readonly campaignName: string,
    private readonly campaignId?: string,
  ) {
    this.filename = `${runId}_${sanitiseFilename(campaignName, 'campaign')}_results.csv`
  }

  append(result: RecipientResult): void {
    this.rows.push({ ...result })
    const doc = {
      runId: this.runId,
      campaignId: this.campaignId,
      campaignName: this.campaignName,
      seq: this.seq++,
      ...result,
    }
    this.pending = this.pending
      .then(async () => (await col('run_results')).insertOne(doc))
      // A failed insert must not stop the send loop; the CSV is still built from memory.
      .catch(() => undefined)
  }

  async close(): Promise<void> {
    await this.pending
    const csv =
      BOM +
      csvRow(RESULT_HEADERS) +
      this.rows
        .map((r) =>
          csvRow([
            r.rowNumber,
            r.email,
            r.status,
            r.attempts,
            r.messageId ?? '',
            r.error ?? '',
            r.sentAt ?? '',
          ]),
        )
        .join('')
    await saveLog({ name: this.filename, runId: this.runId, kind: 'results', csv })
  }
}

async function saveLog(input: Pick<RunLogDoc, 'name' | 'runId' | 'kind' | 'csv'>): Promise<void> {
  const doc: RunLogDoc = {
    ...input,
    sizeBytes: Buffer.byteLength(input.csv, 'utf8'),
    modifiedAt: new Date().toISOString(),
  }
  await (await col<RunLogDoc>('run_logs')).replaceOne({ name: doc.name }, doc, { upsert: true })
}

export async function listLogs(): Promise<Pick<RunLogDoc, 'name' | 'sizeBytes' | 'modifiedAt'>[]> {
  const docs = await (await col<RunLogDoc>('run_logs'))
    .find({}, { projection: { name: 1, sizeBytes: 1, modifiedAt: 1 } })
    .sort({ modifiedAt: -1 })
    .toArray()
  return docs.map((d) => ({ name: d.name, sizeBytes: d.sizeBytes, modifiedAt: d.modifiedAt }))
}

export async function readLog(name: string): Promise<string | null> {
  const doc = await (await col<RunLogDoc>('run_logs')).findOne({ name })
  return doc?.csv ?? null
}

/**
 * Failed rows written back out in the ORIGINAL spreadsheet column layout, plus
 * an Error column. That file can be uploaded directly as the next batch, which
 * is the whole re-run story: fix what is wrong, upload, send again.
 */
export async function writeFailuresCsv(
  runId: string,
  campaignName: string,
  originalHeaders: string[],
  failedRows: { row: Record<string, string>; error: string }[],
): Promise<string> {
  const filename = `${runId}_${sanitiseFilename(campaignName, 'campaign')}_failures.csv`

  const headers = [...originalHeaders, 'Send Error']
  let body = BOM + csvRow(headers)
  for (const { row, error } of failedRows) {
    body += csvRow([...originalHeaders.map((h) => row[h] ?? ''), error])
  }

  await saveLog({ name: filename, runId, kind: 'failures', csv: body })
  return filename
}

/** Human-readable timestamp for the log columns. */
export function stamp(date = new Date()): string {
  return formatStamp(date)
}
