import { NextResponse } from 'next/server'

import { MissingAppSecretError } from './crypto'
import { UnsupportedSpreadsheetError } from './excel'

/**
 * One place that turns a thrown error into a response. Keeps the route handlers
 * free of repeated try/catch shapes and makes sure the user sees the real
 * message rather than a generic 500.
 */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof MissingAppSecretError) {
    return NextResponse.json({ error: err.message, code: 'no-app-secret' }, { status: 500 })
  }
  if (err instanceof UnsupportedSpreadsheetError) {
    return NextResponse.json({ error: err.message, code: 'bad-spreadsheet' }, { status: 400 })
  }
  const message = err instanceof Error ? err.message : 'Something went wrong.'
  return NextResponse.json({ error: message }, { status: 400 })
}
