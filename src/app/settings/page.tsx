'use client'

import { useCallback, useEffect, useState } from 'react'

import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import type { SenderProfile } from '@/lib/types'

interface VerifyResult {
  ok: boolean
  message: string
  code?: string
  rawError?: string
  hint?: string
}

const PRESETS = {
  o365: { label: 'Office 365 / Outlook', host: 'smtp.office365.com', port: 587, secure: false },
  gmail: { label: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 587, secure: false },
  custom: { label: 'Custom SMTP', host: '', port: 587, secure: false },
} as const

type PresetKey = keyof typeof PRESETS

interface FormState {
  id?: string
  label: string
  fromName: string
  fromEmail: string
  replyTo: string
  host: string
  port: number
  secure: boolean
  authUser: string
  password: string
}

const EMPTY_FORM: FormState = {
  label: '',
  fromName: '',
  fromEmail: '',
  replyTo: '',
  host: PRESETS.o365.host,
  port: PRESETS.o365.port,
  secure: false,
  authUser: '',
  password: '',
}

export default function SettingsPage() {
  const [profiles, setProfiles] = useState<SenderProfile[]>([])
  const [appSecretConfigured, setAppSecretConfigured] = useState(true)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [showForm, setShowForm] = useState(false)
  const [preset, setPreset] = useState<PresetKey>('o365')
  const [saving, setSaving] = useState(false)
  const [verifying, setVerifying] = useState<string | null>(null)
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [profilesRes, configRes] = await Promise.all([
        fetch('/api/profiles').then((r) => r.json()),
        fetch('/api/config').then((r) => r.json()),
      ])
      setProfiles(profilesRes.profiles ?? [])
      setAppSecretConfigured(Boolean(configRes.appSecretConfigured))
      if (!profilesRes.profiles?.length && configRes.defaults) {
        setForm((f) => ({
          ...f,
          host: configRes.defaults.host || f.host,
          port: configRes.defaults.port || f.port,
          secure: Boolean(configRes.defaults.secure),
          fromName: configRes.defaults.fromName || '',
          fromEmail: configRes.defaults.fromEmail || '',
          replyTo: configRes.defaults.replyTo || '',
        }))
      }
    } catch {
      setError('Could not load sender profiles.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function applyPreset(key: PresetKey) {
    setPreset(key)
    const p = PRESETS[key]
    setForm((f) => ({ ...f, host: p.host, port: p.port, secure: p.secure }))
  }

  function startEdit(profile: SenderProfile) {
    setForm({
      id: profile.id,
      label: profile.label,
      fromName: profile.fromName,
      fromEmail: profile.fromEmail,
      replyTo: profile.replyTo,
      host: profile.host,
      port: profile.port,
      secure: profile.secure,
      authUser: profile.authUser,
      password: '',
    })
    setShowForm(true)
    setVerifyResult(null)
    setError('')
    setNotice('')
  }

  async function save() {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const res = await fetch('/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, password: form.password || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save the profile.')
      setNotice(`Saved "${data.profile.label}".`)
      setShowForm(false)
      setForm(EMPTY_FORM)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the profile.')
    } finally {
      setSaving(false)
    }
  }

  /** Verifies unsaved form credentials, or a saved profile by id. */
  async function verify(payload: Record<string, unknown>, key: string) {
    setVerifying(key)
    setVerifyResult(null)
    try {
      const res = await fetch('/api/profiles/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      setVerifyResult(res.ok ? data : { ok: false, message: data.error ?? 'Verification failed.' })
    } catch (err) {
      setVerifyResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Verification failed.',
      })
    } finally {
      setVerifying(null)
    }
  }

  async function remove(profile: SenderProfile) {
    if (!confirm(`Delete the sender profile "${profile.label}"? This cannot be undone.`)) return
    await fetch(`/api/profiles?id=${encodeURIComponent(profile.id)}`, { method: 'DELETE' })
    await load()
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl text-brand-700">Sender profiles</h1>
        <p className="mt-1 text-sm text-ink-500">
          The mailbox each campaign is sent from. Passwords are encrypted before they are written to
          disk and are never sent back to this page.
        </p>
      </div>

      {!appSecretConfigured && (
        <Alert tone="error" title="APP_SECRET is not set">
          <p>
            Profiles cannot be saved until an encryption key exists. Create{' '}
            <code className="rounded bg-white/60 px-1">.env.local</code> in the project folder with:
          </p>
          <pre className="mt-2 overflow-x-auto rounded bg-white/70 p-2 text-xs">
            APP_SECRET=paste-a-long-random-string-here
          </pre>
          <p className="mt-2">
            Generate one by running{' '}
            <code className="rounded bg-white/60 px-1">
              node -e &quot;console.log(require(&apos;crypto&apos;).randomBytes(32).toString(&apos;hex&apos;))&quot;
            </code>{' '}
            then restart the app.
          </p>
        </Alert>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <Alert tone="info" title="Before the first real send">
        Microsoft has been switching off SMTP AUTH on many Microsoft 365 tenants. Use{' '}
        <strong>Test connection</strong> below to confirm the mailbox can actually authenticate. If
        it returns <code>5.7.139</code>, SMTP AUTH is disabled and your IT team has to enable it —
        no password change will help.
      </Alert>

      <Card
        title="Saved profiles"
        subtitle={loading ? 'Loading…' : `${profiles.length} profile${profiles.length === 1 ? '' : 's'}`}
        actions={
          <Button
            onClick={() => {
              setForm(EMPTY_FORM)
              setShowForm(true)
              setVerifyResult(null)
            }}
            disabled={!appSecretConfigured}
          >
            Add profile
          </Button>
        }
      >
        {loading ? (
          <p className="text-sm text-ink-400">Loading…</p>
        ) : profiles.length === 0 ? (
          <p className="text-sm text-ink-500">
            No sender profiles yet. Add one to start building a campaign.
          </p>
        ) : (
          <div className="divide-y divide-hairline">
            {profiles.map((profile) => (
              <div key={profile.id} className="flex flex-wrap items-center gap-4 py-3">
                <div className="min-w-56 flex-1">
                  <p className="font-semibold text-ink-900">{profile.label}</p>
                  <p className="text-sm text-ink-500">
                    {profile.fromName ? `${profile.fromName} · ` : ''}
                    {profile.fromEmail}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    {profile.host}:{profile.port} · {profile.secure ? 'SSL/TLS' : 'STARTTLS'}
                    {profile.replyTo ? ` · replies to ${profile.replyTo}` : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => verify({ profileId: profile.id }, profile.id)}
                    disabled={verifying !== null}
                  >
                    {verifying === profile.id && <Spinner />}
                    Test connection
                  </Button>
                  <Button variant="ghost" onClick={() => startEdit(profile)}>
                    Edit
                  </Button>
                  <Button variant="ghost" onClick={() => void remove(profile)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {verifyResult && (
          <div className="mt-4">
            <Alert
              tone={verifyResult.ok ? 'success' : 'error'}
              title={verifyResult.ok ? 'Connected successfully' : 'Connection failed'}
            >
              <p>{verifyResult.message}</p>
              {verifyResult.hint && <p className="mt-2 font-medium">{verifyResult.hint}</p>}
              {verifyResult.rawError && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs underline">
                    Full server response
                  </summary>
                  <pre className="mt-1 overflow-x-auto rounded bg-white/70 p-2 text-xs whitespace-pre-wrap">
                    {verifyResult.rawError}
                  </pre>
                </details>
              )}
            </Alert>
          </div>
        )}
      </Card>

      {showForm && (
        <Card title={form.id ? 'Edit profile' : 'Add sender profile'}>
          <div className="space-y-5">
            <div>
              <span className="mb-2 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
                Provider
              </span>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className={`rounded border px-3 py-1.5 text-sm ${
                      preset === key
                        ? 'border-brand-700 bg-brand-50 font-semibold text-brand-700'
                        : 'border-hairline text-ink-500 hover:border-brand-400'
                    }`}
                  >
                    {PRESETS[key].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Profile name" hint="Only you see this — e.g. “Bhakti — marketing”">
                <input
                  className={inputClass}
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="Bhakti — client updates"
                />
              </Field>
              <Field label="Display name" hint="Shown as the sender name in the inbox">
                <input
                  className={inputClass}
                  value={form.fromName}
                  onChange={(e) => setForm({ ...form, fromName: e.target.value })}
                  placeholder="Envirocare Labs"
                />
              </Field>
              <Field label="From email address">
                <input
                  className={inputClass}
                  type="email"
                  value={form.fromEmail}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      fromEmail: e.target.value,
                      // The SMTP username is almost always the same address.
                      authUser: form.authUser === form.fromEmail ? e.target.value : form.authUser,
                    })
                  }
                  placeholder="name@envirocare.co.in"
                />
              </Field>
              <Field
                label="Reply-to address"
                hint="Optional. Where replies go if not the sending mailbox."
              >
                <input
                  className={inputClass}
                  type="email"
                  value={form.replyTo}
                  onChange={(e) => setForm({ ...form, replyTo: e.target.value })}
                  placeholder="enquiry@envirocare.co.in"
                />
              </Field>
              <Field label="SMTP host">
                <input
                  className={inputClass}
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Port">
                  <input
                    className={inputClass}
                    type="number"
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Encryption" hint={form.secure ? 'SSL/TLS (465)' : 'STARTTLS (587)'}>
                  <select
                    className={inputClass}
                    value={form.secure ? 'ssl' : 'starttls'}
                    onChange={(e) => setForm({ ...form, secure: e.target.value === 'ssl' })}
                  >
                    <option value="starttls">STARTTLS</option>
                    <option value="ssl">SSL/TLS</option>
                  </select>
                </Field>
              </div>
              <Field label="SMTP username" hint="Usually the same as the from address">
                <input
                  className={inputClass}
                  value={form.authUser}
                  onChange={(e) => setForm({ ...form, authUser: e.target.value })}
                  placeholder="name@envirocare.co.in"
                />
              </Field>
              <Field
                label={form.id ? 'App password (leave blank to keep current)' : 'App password'}
                hint="Not your normal sign-in password if the account has 2FA."
              >
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={form.id ? '••••••••  (unchanged)' : ''}
                />
              </Field>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-hairline pt-4">
              <Button onClick={() => void save()} disabled={saving || !appSecretConfigured}>
                {saving && <Spinner />}
                {form.id ? 'Save changes' : 'Save profile'}
              </Button>
              <Button
                variant="secondary"
                disabled={verifying !== null || !form.host || !form.password}
                onClick={() =>
                  void verify(
                    {
                      host: form.host,
                      port: form.port,
                      secure: form.secure,
                      authUser: form.authUser || form.fromEmail,
                      password: form.password,
                    },
                    'form',
                  )
                }
              >
                {verifying === 'form' && <Spinner />}
                Test these details
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowForm(false)
                  setForm(EMPTY_FORM)
                }}
              >
                Cancel
              </Button>
            </div>
            {!form.password && (
              <p className="text-xs text-ink-400">
                Testing before saving needs the password typed in. When editing an existing profile,
                save first, then use Test connection on the profile itself.
              </p>
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
