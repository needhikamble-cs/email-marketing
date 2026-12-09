import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { queryContactsByCategory } from '@/lib/categoryQueries'

export const runtime = 'nodejs'

/** Contacts from every list that carry any of the chosen categories (ids, or "none"). */
export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams
    const categoryIds = (p.get('categories') ?? '').split(',').filter(Boolean)
    if (categoryIds.length === 0) {
      return NextResponse.json({ error: 'Choose at least one topic.' }, { status: 400 })
    }
    return NextResponse.json(
      await queryContactsByCategory({
        categoryIds,
        q: p.get('q') ?? '',
        page: Number(p.get('page') ?? 1),
        pageSize: Number(p.get('pageSize') ?? 50),
      }),
    )
  } catch (err) {
    return errorResponse(err)
  }
}
