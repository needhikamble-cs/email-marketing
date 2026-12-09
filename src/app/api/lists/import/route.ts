import { NextResponse } from 'next/server'
import { z } from 'zod'

import { actorOr401, assertCanEdit, listFail } from '@/lib/listApi'
import { importIntoList } from '@/lib/lists'

export const runtime = 'nodejs'

/** Adds the rows of an uploaded sheet to an existing list. Columns are matched by name; new ones are added. */
export async function POST(request: Request) {
  try {
    const actor = await actorOr401()
    if (actor instanceof NextResponse) return actor
    const input = z
      .object({
        listId: z.string().min(1),
        headers: z.array(z.string()).min(1),
        emailColumn: z.string().min(1, 'Choose which column holds the email address.'),
        rows: z.array(z.record(z.string(), z.unknown())).min(1, 'The file has no rows to import.'),
        categoryIds: z.array(z.string()).optional(),
      })
      .parse(await request.json())
    await assertCanEdit(input.listId, actor)
    const { list, report } = await importIntoList(input.listId, input.headers, input.rows, input.emailColumn, input.categoryIds)
    return NextResponse.json({ list, report })
  } catch (err) {
    return listFail(err)
  }
}
