import ExcelJS from 'exceljs'
import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'

export const runtime = 'nodejs'

/**
 * Builds a blank recipient-list workbook matching a template's placeholders,
 * so the user can fill it in row by row and upload it back in step 2.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { placeholders?: unknown; filename?: unknown }
    const placeholders = Array.isArray(body.placeholders)
      ? body.placeholders.filter((p): p is string => typeof p === 'string' && p.trim() !== '')
      : []
    const filename =
      typeof body.filename === 'string' && body.filename.trim()
        ? body.filename.trim().replace(/\.html?$/i, '')
        : 'recipients'

    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Recipients')

    const headers = ['Email address', ...placeholders]
    sheet.addRow(headers)
    sheet.getRow(1).font = { bold: true }
    sheet.columns = headers.map((header) => ({
      header,
      width: Math.max(header.length + 4, 20),
    }))

    const buffer = await workbook.xlsx.writeBuffer()

    return new NextResponse(buffer as unknown as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}-recipients-template.xlsx"`,
      },
    })
  } catch (err) {
    return errorResponse(err)
  }
}
