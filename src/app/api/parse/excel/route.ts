import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { parseSpreadsheet } from '@/lib/excel'
import { autoMap } from '@/lib/mapping'

export const runtime = 'nodejs'

const MAX_SHEET_BYTES = 25 * 1024 * 1024
const MAX_ROWS = 20_000

export async function POST(request: Request) {
  try {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No spreadsheet was uploaded.' }, { status: 400 })
    }
    if (file.size > MAX_SHEET_BYTES) {
      return NextResponse.json(
        { error: 'That spreadsheet is larger than 25 MB.' },
        { status: 400 },
      )
    }

    const requestedSheet = (form.get('sheet') as string | null) ?? undefined
    const placeholdersRaw = (form.get('placeholders') as string | null) ?? '[]'
    const placeholders: string[] = JSON.parse(placeholdersRaw)

    const buffer = Buffer.from(await file.arrayBuffer())
    const sheet = await parseSpreadsheet(buffer, file.name, requestedSheet)

    if (sheet.rows.length === 0) {
      return NextResponse.json(
        { error: `Sheet "${sheet.activeSheet}" has a header row but no data rows.` },
        { status: 400 },
      )
    }
    if (sheet.rows.length > MAX_ROWS) {
      return NextResponse.json(
        {
          error:
            `This sheet has ${sheet.rows.length.toLocaleString('en-IN')} rows, above the ` +
            `${MAX_ROWS.toLocaleString('en-IN')} limit for one campaign. Split it into ` +
            'smaller batches — which is also safer for your daily sending limit.',
        },
        { status: 400 },
      )
    }

    return NextResponse.json({
      filename: file.name,
      ...sheet,
      auto: autoMap(placeholders, sheet.headers),
    })
  } catch (err) {
    return errorResponse(err)
  }
}
