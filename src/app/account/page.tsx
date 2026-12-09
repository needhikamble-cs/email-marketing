'use client'

import { useState } from 'react'

import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'

const MIN_PASSWORD = 10

export default function AccountPage() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmNext, setConfirmNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setDone(false)
    if (next.length < MIN_PASSWORD) return setError(`New password must be at least ${MIN_PASSWORD} characters.`)
    if (next !== confirmNext) return setError('The two new passwords do not match.')
    setBusy(true)
    try {
      const res = await fetch('/api/account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not change the password.')
      setDone(true)
      setCurrent('')
      setNext('')
      setConfirmNext('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="font-serif text-2xl text-brand-700">Change password</h1>
        <p className="mt-1 text-sm text-ink-500">Use at least {MIN_PASSWORD} characters. Do not reuse a password from another system.</p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {done && <Alert tone="success">Password changed. Use the new one next time you sign in.</Alert>}
      <Card>
        <form className="space-y-4" onSubmit={(e) => void submit(e)}>
          <Field label="Current password">
            <input type="password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Field label="New password">
            <input type="password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
          </Field>
          <Field label="Repeat new password">
            <input type="password" className={inputClass} value={confirmNext} onChange={(e) => setConfirmNext(e.target.value)} autoComplete="new-password" required />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy && <Spinner />}
            Change password
          </Button>
        </form>
      </Card>
    </div>
  )
}
