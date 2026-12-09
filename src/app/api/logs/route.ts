import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { listLogs, readLog } from '@/lib/csvLog'

export const runtime = 'nodejs'

/** Lists past campaign logs, newest first, or downloads one by name. */
export async function GET(request: Request) {
  try {
    const file = new URL(request.url).searchParams.get('file')

    if (file) {
      if (!file.endsWith('.csv')) {
        return NextResponse.json({ error: 'Only CSV logs can be downloaded.' }, { status: 400 })
      }
      const csv = await readLog(file)
      if (csv === null) {
        return NextResponse.json({ error: 'That log file no longer exists.' }, { status: 404 })
      }
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${file.replace(/"/g, '')}"`,
        },
      })
    }

    return NextResponse.json({ files: await listLogs() })
  } catch (err) {
    return errorResponse(err)
  }
}
