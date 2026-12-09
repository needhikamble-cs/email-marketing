import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { listToCsv } from '@/lib/lists'
import { sanitiseFilename } from '@/lib/paths'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing list id.' }, { status: 400 })
    const { name, csv } = await listToCsv(id)
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${sanitiseFilename(name, 'contacts')}.csv"`,
      },
    })
  } catch (err) {
    return errorResponse(err)
  }
}
