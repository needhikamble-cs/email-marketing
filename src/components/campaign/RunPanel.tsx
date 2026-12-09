'use client'

import { useEffect, useRef, useState } from 'react'

import { Alert, Button, Card, Spinner, Stat } from '@/components/ui'
import type { RecipientResult, RunSnapshot } from '@/lib/types'

/**
 * Live progress for a running batch, and the results once it finishes.
 * Progress arrives over SSE; if that connection drops the panel falls back to
 * polling so the numbers never freeze silently.
 */
export function RunPanel({ runId, onReset }: { runId: string; onReset: () => void }) {
  const [run, setRun] = useState<RunSnapshot | null>(null)
  const [connectionLost, setConnectionLost] = useState(false)
  const [busy, setBusy] = useState(false)
  const finished = useRef(false)

  useEffect(() => {
    finished.current = false
    const source = new EventSource(`/api/send/stream?runId=${encodeURIComponent(runId)}`)

    source.addEventListener('progress', (event) => {
      const progress = JSON.parse((event as MessageEvent).data)
      setRun((prev) => ({ ...(prev ?? { results: [] }), ...progress }) as RunSnapshot)
      setConnectionLost(false)
    })

    source.addEventListener('done', (event) => {
      finished.current = true
      setRun(JSON.parse((event as MessageEvent).data))
      source.close()
    })

    source.onerror = () => {
      if (finished.current) return
      setConnectionLost(true)
      source.close()
    }

    return () => source.close()
  }, [runId])

  // Fallback polling, only while the SSE link is down and the run is live.
  useEffect(() => {
    if (!connectionLost || finished.current) return
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/send/control?runId=${encodeURIComponent(runId)}`)
        const data = await res.json()
        if (res.ok) {
          setRun(data.run)
          if (['completed', 'stopped', 'failed'].includes(data.run.status)) {
            finished.current = true
            clearInterval(timer)
          }
        }
      } catch {
        // Keep trying; the dev server may just be restarting.
      }
    }, 3000)
    return () => clearInterval(timer)
  }, [connectionLost, runId])

  async function control(action: 'pause' | 'resume' | 'stop') {
    if (action === 'stop' && !confirm('Stop this send? Messages already sent cannot be recalled.')) {
      return
    }
    setBusy(true)
    try {
      await fetch('/api/send/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId, action }),
      })
    } finally {
      setBusy(false)
    }
  }

  if (!run) {
    return (
      <Card title="Sending">
        <p className="flex items-center gap-2 text-sm text-ink-500">
          <Spinner /> Connecting to the send…
        </p>
      </Card>
    )
  }

  const isLive = ['running', 'paused', 'stopping'].includes(run.status)
  const percent = run.total > 0 ? Math.round((run.processed / run.total) * 100) : 0
  const failures = (run.results ?? []).filter((r) => r.status === 'failed')

  return (
    <div className="space-y-5">
      <Card
        title={isLive ? 'Sending in progress' : 'Send finished'}
        subtitle={run.campaignName}
        actions={
          isLive ? (
            <div className="flex gap-2">
              {run.status === 'running' && (
                <Button variant="secondary" disabled={busy} onClick={() => void control('pause')}>
                  Pause
                </Button>
              )}
              {run.status === 'paused' && (
                <Button variant="secondary" disabled={busy} onClick={() => void control('resume')}>
                  Resume
                </Button>
              )}
              <Button variant="danger" disabled={busy} onClick={() => void control('stop')}>
                Stop
              </Button>
            </div>
          ) : (
            <Button variant="secondary" onClick={onReset}>
              Start a new campaign
            </Button>
          )
        }
      >
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex justify-between text-sm">
              <span className="font-semibold text-ink-900">
                {statusLabel(run.status)}
                {run.current && run.status === 'running' && (
                  <span className="ml-2 font-normal text-ink-500">— {run.current}</span>
                )}
              </span>
              <span className="tabular text-ink-500">
                {run.processed} of {run.total} ({percent}%)
              </span>
            </div>
            <div
              className="h-3 w-full overflow-hidden rounded bg-shell"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full transition-all duration-300 ${
                  run.status === 'failed'
                    ? 'bg-red-600'
                    : run.status === 'paused'
                      ? 'bg-amber-500'
                      : 'bg-leaf-500'
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Sent" value={run.sent} tone="text-leaf-600" />
            <Stat
              label="Failed"
              value={run.failed}
              tone={run.failed ? 'text-red-700' : 'text-ink-400'}
            />
            <Stat
              label="Skipped"
              value={run.skipped}
              tone={run.skipped ? 'text-amber-600' : 'text-ink-400'}
            />
            <Stat label="Remaining" value={Math.max(0, run.total - run.processed)} />
          </div>

          {connectionLost && isLive && (
            <Alert tone="warn" title="Live connection dropped">
              The send is still running on the server. Falling back to polling every few seconds.
            </Alert>
          )}

          {run.fatalError && (
            <Alert tone="error" title="The run stopped early">
              {run.fatalError}
            </Alert>
          )}

          {run.status === 'completed' && run.failed === 0 && (
            <Alert tone="success" title="All messages sent">
              {run.sent} message{run.sent === 1 ? '' : 's'} delivered to the mail server without
              error. Delivery to the recipient&apos;s inbox is not guaranteed by this — check for
              bounce replies in the sending mailbox.
            </Alert>
          )}

          {(run.resultsCsv || run.failuresCsv) && (
            <div className="flex flex-wrap gap-2 border-t border-hairline pt-4">
              {run.resultsCsv && (
                <a
                  className="rounded border border-brand-700 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                  href={`/api/logs?file=${encodeURIComponent(run.resultsCsv)}`}
                >
                  Download full results CSV
                </a>
              )}
              {run.failuresCsv && (
                <a
                  className="rounded border border-red-700 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                  href={`/api/logs?file=${encodeURIComponent(run.failuresCsv)}`}
                >
                  Download failed rows (re-upload to retry)
                </a>
              )}
            </div>
          )}
        </div>
      </Card>

      {failures.length > 0 && (
        <Card title={`${failures.length} failed`} subtitle="These addresses did not receive the email.">
          <ResultTable results={failures} />
        </Card>
      )}

      {!isLive && (run.results?.length ?? 0) > 0 && (
        <Card title="Full log" subtitle={`${run.results.length} rows`}>
          <ResultTable results={run.results} />
        </Card>
      )}
    </div>
  )
}

function ResultTable({ results }: { results: RecipientResult[] }) {
  return (
    <div className="max-h-96 overflow-auto border border-hairline">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-shell">
          <tr className="text-left">
            <th className="px-3 py-2 font-semibold">Row</th>
            <th className="px-3 py-2 font-semibold">Email</th>
            <th className="px-3 py-2 font-semibold">Status</th>
            <th className="px-3 py-2 font-semibold">Detail</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={`${r.rowNumber}-${r.email}`} className="border-t border-hairline">
              <td className="tabular px-3 py-2 text-ink-400">{r.rowNumber}</td>
              <td className="px-3 py-2">{r.email || '(blank)'}</td>
              <td className="px-3 py-2">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${
                    r.status === 'sent'
                      ? 'bg-leaf-100 text-leaf-700'
                      : r.status === 'failed'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {r.status}
                </span>
              </td>
              <td className="px-3 py-2 text-ink-500">
                {r.error || r.sentAt || ''}
                {r.attempts > 1 && (
                  <span className="ml-1 text-xs text-ink-400">({r.attempts} attempts)</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function statusLabel(status: RunSnapshot['status']): string {
  switch (status) {
    case 'running':
      return 'Sending'
    case 'paused':
      return 'Paused'
    case 'stopping':
      return 'Stopping after the current message'
    case 'stopped':
      return 'Stopped by you'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Stopped by an error'
    default:
      return status
  }
}
