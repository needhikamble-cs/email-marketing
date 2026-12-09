import { NextResponse } from 'next/server'
import { z } from 'zod'

import { errorResponse } from '@/lib/apiError'
import { MAX_LIST_ROWS, getListRows } from '@/lib/lists'
import { autoMap } from '@/lib/mapping'

export const runtime = 'nodejs'

/**
 * Loads a saved list as campaign recipients, in the same shape /api/parse/excel
 * returns for an uploaded sheet, including the auto column mapping.
 */
export async function POST(request: Request) {
  try {
    const { id, placeholders } = z
      .object({ id: z.string().min(1), placeholders: z.array(z.string()).default([]) })
      .parse(await request.json())
    const { list, rows } = await getListRows(id)
    if (rows.length === 0) {
      return NextResponse.json({ error: `The list "${list.name}" has no contacts.` }, { status: 400 })
    }
    if (rows.length > MAX_LIST_ROWS) {
      return NextResponse.json({ error: 'This list is too large for one campaign.' }, { status: 400 })
    }
    const auto = autoMap(placeholders, list.headers)
    // The list already knows its address column; trust that over the guess.
    auto.emailColumn = list.emailColumn
    return NextResponse.json({
      listId: list.id,
      filename: list.name,
      sheetNames: [],
      activeSheet: '',
      headers: list.headers,
      rows,
      auto,
    })
  } catch (err) {
    return err instanceof z.ZodError
      ? NextResponse.json({ error: err.issues[0]?.message ?? 'Invalid input.' }, { status: 400 })
      : errorResponse(err)
  }
}
