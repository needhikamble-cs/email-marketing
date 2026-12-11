'use client'

import { useRef, useState } from 'react'

import { FilePicker } from '@/components/library/FilePicker'
import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'

import { formatBytes, type StepProps } from './state'

export function ComposeStep({ campaign, update, profiles }: StepProps) {
  const subjectRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [pickingFiles, setPickingFiles] = useState(false)

  const profile = profiles.find((p) => p.id === campaign.profileId)
  const attachmentTotal = campaign.attachments.reduce((sum, a) => sum + a.sizeBytes, 0)

  /** Inserts a placeholder at the cursor rather than appending blindly. */
  function insertPlaceholder(name: string) {
    const input = subjectRef.current
    const token = `{{${name}}}`
    if (!input) {
      update({ subject: campaign.subject + token })
      return
    }
    const start = input.selectionStart ?? campaign.subject.length
    const end = input.selectionEnd ?? start
    const next = campaign.subject.slice(0, start) + token + campaign.subject.slice(end)
    update({ subject: next })
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + token.length, start + token.length)
    })
  }

  async function uploadAttachments(files: FileList) {
    setUploading(true)
    setError('')
    try {
      const body = new FormData()
      Array.from(files).forEach((f) => body.append('files', f))
      const res = await fetch('/api/attachments', { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not upload the attachments.')
      update({ attachments: [...campaign.attachments, ...data.attachments] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload the attachments.')
    } finally {
      setUploading(false)
    }
  }

  async function removeAttachment(storedAs: string) {
    await fetch(`/api/attachments?storedAs=${encodeURIComponent(storedAs)}`, { method: 'DELETE' })
    update({ attachments: campaign.attachments.filter((a) => a.storedAs !== storedAs) })
  }

  return (
    <Card title="Subject and options">
      <div className="space-y-5">
        <Field
          label="Subject line"
          hint="Placeholders work here too — click a chip below to insert one."
        >
          <input
            ref={subjectRef}
            className={inputClass}
            value={campaign.subject}
            onChange={(e) => update({ subject: e.target.value })}
            placeholder="Envirocare regulatory update — August 2026"
          />
        </Field>

        {campaign.placeholders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-400">Insert:</span>
            {campaign.placeholders.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => insertPlaceholder(p)}
                className="rounded bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
              >
                {`{{${p}}}`}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Reply-to address"
            hint={
              profile?.replyTo
                ? `Leave blank to use the profile default (${profile.replyTo}).`
                : 'Leave blank to have replies go to the sending mailbox.'
            }
          >
            <input
              className={inputClass}
              type="email"
              value={campaign.replyTo}
              onChange={(e) => update({ replyTo: e.target.value })}
              placeholder="enquiry@envirocare.co.in"
            />
          </Field>

          <Field
            label="Send rate (messages per minute)"
            hint="Office 365 throttles above roughly 30/min. 25 is a safe default."
          >
            <input
              className={inputClass}
              type="number"
              min={1}
              max={120}
              value={campaign.ratePerMinute}
              onChange={(e) => update({ ratePerMinute: Number(e.target.value) })}
            />
          </Field>

          <Field label="Retries per message" hint="Only for timeouts and temporary SMTP errors.">
            <input
              className={inputClass}
              type="number"
              min={0}
              max={5}
              value={campaign.maxRetries}
              onChange={(e) => update({ maxRetries: Number(e.target.value) })}
            />
          </Field>
        </div>

        <label className="flex items-start gap-3 rounded border border-hairline bg-shell px-4 py-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={campaign.trackEngagement}
            onChange={(e) => update({ trackEngagement: e.target.checked })}
          />
          <span>
            <span className="font-semibold text-ink-900">Track opens and clicks</span>
            <span className="mt-0.5 block text-ink-500">
              Adds a tiny invisible image (to count opens) and routes links through this app (to count
              clicks). Turn it off for a sensitive send. An Unsubscribe link is always added, and
              delivery and bounces are still reported. Opens can be overcounted, because some mail
              apps load images automatically.
            </span>
          </span>
        </label>

        <div className="border-t border-hairline pt-4">
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
            Attachments (same file for every recipient)
          </span>
          <input
            type="file"
            multiple
            className="w-full text-sm file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700 file:ring-1 file:ring-brand-700 hover:file:bg-brand-50"
            onChange={(e) => {
              if (e.target.files?.length) void uploadAttachments(e.target.files)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className="mt-2 text-sm font-semibold text-brand-700 hover:underline"
            onClick={() => setPickingFiles(true)}
          >
            Or choose from the Library…
          </button>
          {pickingFiles && (
            <FilePicker
              already={[]}
              remainingBytes={15 * 1024 * 1024 - attachmentTotal}
              onClose={() => setPickingFiles(false)}
              onAttach={(files) => {
                update({ attachments: [...campaign.attachments, ...files] })
                setPickingFiles(false)
              }}
            />
          )}
          {uploading && (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-500">
              <Spinner /> Uploading…
            </p>
          )}
          {error && (
            <div className="mt-2">
              <Alert tone="error">{error}</Alert>
            </div>
          )}

          {campaign.attachments.length > 0 && (
            <>
              <ul className="mt-3 divide-y divide-hairline border border-hairline">
                {campaign.attachments.map((att) => (
                  <li
                    key={att.storedAs}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <span className="truncate">{att.filename}</span>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="text-ink-400">{formatBytes(att.sizeBytes)}</span>
                      <button
                        type="button"
                        className="text-xs text-red-700 underline"
                        onClick={() => void removeAttachment(att.storedAs)}
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-400">
                Total {formatBytes(attachmentTotal)}. Every recipient gets a copy — large
                attachments slow the batch and are more likely to be filtered.
              </p>
            </>
          )}
        </div>
      </div>
    </Card>
  )
}
