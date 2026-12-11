'use client'

import { useEffect, useRef, useState } from 'react'

import { Alert, Button, Spinner, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'

const KINDS: { id: string; label: string }[] = [
  { id: 'suggestion', label: 'Suggestion' },
  { id: 'problem', label: 'Something is not working' },
  { id: 'question', label: 'Question' },
  { id: 'other', label: 'Other' },
]

/** "Send feedback" pop-up opened from the three-dot menu. Saves the note with the page it was sent from. */
export function FeedbackDialog({ page, onClose }: { page: string; onClose: () => void }) {
  const [kind, setKind] = useState('suggestion')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    box.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, message, page }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Could not send your feedback. Please try again.')
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your feedback. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Send feedback">
      <button type="button" aria-label="Close feedback" className="absolute inset-0 bg-ink-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card relative max-h-full w-full max-w-md overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink-900">Send feedback</h2>
            <p className="mt-1 text-sm text-ink-500">Tell us what would make this app better, or what went wrong.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-ink-500 hover:bg-ice-100">
            <ZIcon d={ZP.close} size={18} />
          </button>
        </div>

        {sent ? (
          <div className="mt-5">
            <Alert tone="success" title="Thank you">
              Your feedback has been saved.
            </Alert>
            <div className="mt-4 flex justify-end">
              <Button onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <label className="block text-[13px] font-semibold text-ink-700">
              What is it about?
              <select value={kind} onChange={(e) => setKind(e.target.value)} className={`${inputClass} mt-1`}>
                {KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[13px] font-semibold text-ink-700">
              Your feedback
              <textarea
                ref={box}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                maxLength={2000}
                required
                placeholder="Write a few words. Please do not include client names, sample IDs or test results."
                className={`${inputClass} mt-1 resize-y font-normal`}
              />
              <span className="mt-1 block text-right text-xs font-normal text-ink-400">{message.length} / 2000</span>
            </label>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || message.trim().length < 5}>
                {busy && <Spinner />} Send feedback
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
