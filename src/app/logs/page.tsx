'use client'

import { useEffect, useState } from 'react'

import { formatBytes } from '@/components/campaign/state'
import { Alert, Card } from '@/components/ui'

interface LogFile {
  name: string
  sizeBytes: number
  modifiedAt: string
}

export default function LogsPage() {
  const [files, setFiles] = useState<LogFile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    void fetch('/api/logs')
      .then((r) => r.json())
      .then((d) => setFiles(d.files ?? []))
      .catch(() => setError('Could not read the logs.'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl text-brand-700">Send logs</h1>
        <p className="mt-1 text-sm text-ink-500">
          One results CSV per campaign, plus a failures CSV when anything did not go through. Both
          open directly in Excel.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card title={loading ? 'Loading…' : `${files.length} log file${files.length === 1 ? '' : 's'}`}>
        {files.length === 0 && !loading ? (
          <p className="text-sm text-ink-500">No campaigns have been sent yet.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {files.map((file) => {
              const isFailures = file.name.endsWith('_failures.csv')
              return (
                <div key={file.name} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                  <div className="min-w-64 flex-1">
                    <p className="font-mono text-xs break-all text-ink-900">{file.name}</p>
                    <p className="mt-0.5 text-xs text-ink-400">
                      {new Date(file.modifiedAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {formatBytes(file.sizeBytes)}
                      {isFailures && (
                        <span className="ml-2 rounded bg-red-100 px-2 py-0.5 font-semibold text-red-800">
                          failures — re-uploadable
                        </span>
                      )}
                    </p>
                  </div>
                  <a
                    className="rounded border border-brand-700 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                    href={`/api/logs?file=${encodeURIComponent(file.name)}`}
                  >
                    Download
                  </a>
                </div>
              )
            })}
          </div>
        )}
        <p className="mt-4 text-xs text-ink-400">
          Logs are stored in the database. They contain client email addresses — treat them as
          confidential and do not share them outside the organisation.
        </p>
      </Card>
    </div>
  )
}
