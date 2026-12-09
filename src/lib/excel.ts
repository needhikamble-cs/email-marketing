import ExcelJS from 'exceljs'
import Papa from 'papaparse'

import type { SheetData } from './types'

/**
 * Recipient lists arrive as .xlsx or .csv.
 *
 * Legacy .xls (Excel 97-2003) is not supported: the only maintained npm reader
 * for it carries prototype-pollution advisories. Re-saving as .xlsx in Excel
 * takes one click, so the trade-off favours not shipping the vulnerable parser.
 */

export class UnsupportedSpreadsheetError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsupportedSpreadsheetError'
  }
}

/** Turns whatever ExcelJS hands back for a cell into a trimmed string. */
function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ''

  if (value instanceof Date) {
    // Dates in a mail-merge sheet are almost always meant to be read, not
    // computed with, so render them the way the rest of the business writes them.
    return formatDate(value)
  }

  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text.trim()
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim()
    }
    if ('result' in value) return cellToString(value.result as ExcelJS.CellValue)
    if ('hyperlink' in value && typeof value.hyperlink === 'string') return value.hyperlink.trim()
    if ('error' in value) return ''
  }

  return String(value).trim()
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  return `${dd}-${MONTHS[date.getMonth()]}-${date.getFullYear()}`
}

/** Makes headers unique and non-empty so a blank header cannot swallow a column. */
function normaliseHeaders(raw: string[]): string[] {
  const used = new Map<string, number>()
  return raw.map((header, index) => {
    const base = header.trim() || `Column ${index + 1}`
    const count = used.get(base.toLowerCase()) ?? 0
    used.set(base.toLowerCase(), count + 1)
    return count === 0 ? base : `${base} (${count + 1})`
  })
}

function buildSheetData(
  sheetNames: string[],
  activeSheet: string,
  headerRow: string[],
  dataRows: string[][],
): SheetData {
  const headers = normaliseHeaders(headerRow)
  const rows: Record<string, string>[] = []
  let blankRowsSkipped = 0

  for (const cells of dataRows) {
    if (cells.every((cell) => cell === '')) {
      blankRowsSkipped += 1
      continue
    }
    const record: Record<string, string> = {}
    headers.forEach((header, index) => {
      record[header] = cells[index] ?? ''
    })
    rows.push(record)
  }

  return { sheetNames, activeSheet, headers, rows, blankRowsSkipped }
}

export async function parseSpreadsheet(
  buffer: Buffer,
  filename: string,
  requestedSheet?: string,
): Promise<SheetData> {
  const lower = filename.toLowerCase()

  if (lower.endsWith('.xls')) {
    throw new UnsupportedSpreadsheetError(
      'This is a legacy .xls file (Excel 97-2003), which this app does not read. ' +
        'Open it in Excel and use File > Save As > Excel Workbook (.xlsx), then upload again.',
    )
  }

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return parseCsv(buffer)
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
    return parseXlsx(buffer, requestedSheet)
  }

  throw new UnsupportedSpreadsheetError(
    `Unsupported file type "${filename}". Upload an .xlsx or .csv file.`,
  )
}

function parseCsv(buffer: Buffer): SheetData {
  // Strip a UTF-8 BOM — Excel adds one on "CSV UTF-8" export and it would
  // otherwise become part of the first header name.
  const text = buffer.toString('utf8').replace(/^﻿/, '')
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false })

  const grid = (parsed.data as string[][]).map((row) =>
    row.map((cell) => (cell ?? '').toString().trim()),
  )
  if (grid.length === 0) {
    throw new UnsupportedSpreadsheetError('The CSV file is empty.')
  }

  const [headerRow, ...dataRows] = grid
  return buildSheetData(['CSV'], 'CSV', headerRow, dataRows)
}

async function parseXlsx(buffer: Buffer, requestedSheet?: string): Promise<SheetData> {
  const workbook = new ExcelJS.Workbook()
  // ExcelJS types the argument as its own Buffer alias; the Node Buffer is
  // accepted at runtime.
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer)

  const sheetNames = workbook.worksheets.map((ws) => ws.name)
  if (sheetNames.length === 0) {
    throw new UnsupportedSpreadsheetError('The workbook contains no worksheets.')
  }

  const worksheet =
    (requestedSheet ? workbook.getWorksheet(requestedSheet) : undefined) ?? workbook.worksheets[0]
  if (!worksheet) {
    throw new UnsupportedSpreadsheetError(`Sheet "${requestedSheet}" was not found in the workbook.`)
  }

  const columnCount = Math.max(worksheet.columnCount, 1)
  const grid: string[][] = []
  worksheet.eachRow({ includeEmpty: true }, (row) => {
    const cells: string[] = []
    for (let col = 1; col <= columnCount; col += 1) {
      cells.push(cellToString(row.getCell(col).value))
    }
    grid.push(cells)
  })

  // Skip any decorative blank rows above the real header.
  const headerIndex = grid.findIndex((row) => row.some((cell) => cell !== ''))
  if (headerIndex === -1) {
    throw new UnsupportedSpreadsheetError(`Sheet "${worksheet.name}" is empty.`)
  }

  return buildSheetData(
    sheetNames,
    worksheet.name,
    grid[headerIndex],
    grid.slice(headerIndex + 1),
  )
}
