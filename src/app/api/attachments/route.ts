import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { ObjectId } from 'mongodb'
import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/apiError'
import { attachmentBucket } from '@/lib/db'
import { sanitiseFilename } from '@/lib/paths'
import type { CampaignAttachment } from '@/lib/types'

export const runtime = 'nodejs'

/** Per-file and per-campaign ceilings. Large attachments hurt deliverability. */
const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_TOTAL_BYTES = 15 * 1024 * 1024

export async function POST(request: Request) {
  try {
    const bucket = await attachmentBucket()
    const form = await request.formData()
    const files = form.getAll('files').filter((f): f is File => f instanceof File)

    if (files.length === 0) {
      return NextResponse.json({ error: 'No files were uploaded.' }, { status: 400 })
    }

    const total = files.reduce((sum, f) => sum + f.size, 0)
    if (total > MAX_TOTAL_BYTES) {
      return NextResponse.json(
        {
          error:
            `Attachments total ${(total / 1024 / 1024).toFixed(1)} MB. Keep the total under 15 MB — ` +
            'large attachments get bounced by recipient mail servers and hurt deliverability. ' +
            'Consider linking to the file instead.',
        },
        { status: 400 },
      )
    }

    const saved: CampaignAttachment[] = []
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `"${file.name}" is larger than 10 MB.` },
          { status: 400 },
        )
      }
      const upload = bucket.openUploadStream(sanitiseFilename(file.name, 'attachment'), {
        metadata: { contentType: file.type || 'application/octet-stream' },
      })
      await pipeline(Readable.from(Buffer.from(await file.arrayBuffer())), upload)
      const storedAs = upload.id.toHexString()
      saved.push({
        filename: file.name,
        storedAs,
        sizeBytes: file.size,
        contentType: file.type || 'application/octet-stream',
      })
    }

    return NextResponse.json({ attachments: saved })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const storedAs = new URL(request.url).searchParams.get('storedAs')
    if (!storedAs) return NextResponse.json({ error: 'Missing file reference.' }, { status: 400 })
    if (!ObjectId.isValid(storedAs)) {
      return NextResponse.json({ error: 'Invalid file reference.' }, { status: 400 })
    }
    try {
      await (await attachmentBucket()).delete(new ObjectId(storedAs))
    } catch (err) {
      // Already gone is fine; anything else is a real error.
      if (!/FileNotFound/i.test(String((err as Error)?.name + (err as Error)?.message))) throw err
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
