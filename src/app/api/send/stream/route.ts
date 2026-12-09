import { getRun, subscribe } from '@/lib/runner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Server-sent events carrying live progress. Polling would work too, but SSE
 * keeps the progress bar smooth without hammering the route once a second for
 * an hour-long batch.
 */
export async function GET(request: Request) {
  const runId = new URL(request.url).searchParams.get('runId')
  if (!runId) return new Response('Missing runId', { status: 400 })

  const initial = getRun(runId)
  if (!initial) return new Response('Run not found', { status: 404 })

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    start(controller) {
      let closed = false

      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          closed = true
        }
      }

      const finish = () => {
        if (closed) return
        closed = true
        unsubscribe()
        clearInterval(heartbeat)
        try {
          controller.close()
        } catch {
          // Already closed by the client disconnecting.
        }
      }

      send('progress', initial)

      const unsubscribe = subscribe(runId, (progress) => {
        send('progress', progress)
        const finished = ['completed', 'stopped', 'failed'].includes(progress.status)
        if (finished) {
          // Send the full snapshot last so the results screen has everything,
          // including the CSV filenames.
          send('done', getRun(runId))
          finish()
        }
      })

      // Proxies and browsers drop an idle connection; a comment line keeps it warm.
      const heartbeat = setInterval(() => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'))
        } catch {
          finish()
        }
      }, 15_000)

      request.signal.addEventListener('abort', finish)

      // If the run finished between the page loading and this connection
      // opening, close it out straight away rather than hanging.
      if (['completed', 'stopped', 'failed'].includes(initial.status)) {
        send('done', getRun(runId))
        finish()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
