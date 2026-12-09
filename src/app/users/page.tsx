'use client'

import { useCallback, useEffect, useState } from 'react'

import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import type { PublicUser, Role } from '@/lib/users'

const MIN_PASSWORD = 10

/** A readable random password the admin can pass on. No look-alike characters. */
function suggestPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint32Array(14))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

function fmtDate(iso: string): string {
  if (!iso) return 'Never'
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

interface NewUser {
  name: string
  email: string
  role: Role
  password: string
}
const EMPTY: NewUser = { name: '', email: '', role: 'user', password: '' }

export default function UsersPage() {
  const [users, setUsers] = useState<PublicUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState<NewUser>(EMPTY)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState('')
  const [editing, setEditing] = useState<PublicUser | null>(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState<Role>('user')
  const [resetting, setResetting] = useState<PublicUser | null>(null)
  const [resetPassword, setResetPassword] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/users')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load users.')
      setUsers(data.users)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load users.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function call(url: string, method: string, body: unknown, key: string) {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'That did not work.')
      if (data.users) setUsers(data.users)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work.')
      return false
    } finally {
      setBusy('')
    }
  }

  async function create() {
    if (!form.name.trim()) return setError('Enter the person’s name.')
    if (!form.email.includes('@')) return setError('Enter a valid email address.')
    if (form.password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`)
    const ok = await call('/api/users', 'POST', form, 'create')
    if (ok) {
      setNotice(`Created ${form.email.trim().toLowerCase()}. Give them the password you set; it cannot be shown again.`)
      setForm(EMPTY)
      setShowForm(false)
    }
  }

  async function saveEdit() {
    if (!editing) return
    const ok = await call(`/api/users/${editing.id}`, 'PATCH', { name: editName, role: editRole }, 'edit')
    if (ok) {
      setNotice(`Saved changes for ${editing.email}.`)
      setEditing(null)
    }
  }

  async function toggleActive(u: PublicUser) {
    const verb = u.active ? 'Disable' : 'Enable'
    if (!confirm(`${verb} ${u.name} (${u.email})?${u.active ? ' They will be signed out within a few seconds.' : ''}`)) return
    const ok = await call(`/api/users/${u.id}`, 'PATCH', { active: !u.active }, `toggle-${u.id}`)
    if (ok) setNotice(`${u.email} is now ${u.active ? 'disabled' : 'enabled'}.`)
  }

  async function doReset() {
    if (!resetting) return
    if (resetPassword.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`)
    const ok = await call(`/api/users/${resetting.id}`, 'PATCH', { password: resetPassword }, 'reset')
    if (ok) {
      setNotice(`Password reset for ${resetting.email}. Give them the new password; it cannot be shown again.`)
      setResetting(null)
      setResetPassword('')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl text-brand-700">Users</h1>
          <p className="mt-1 text-sm text-ink-500">
            Only you and other administrators can create accounts. Admins manage users; Users run campaigns.
          </p>
        </div>
        {!showForm && (
          <Button
            onClick={() => {
              setShowForm(true)
              setEditing(null)
              setResetting(null)
              setError('')
              setNotice('')
            }}
          >
            + Add user
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {showForm && (
        <Card title="Add user" subtitle={`Set a starting password (at least ${MIN_PASSWORD} characters) and pass it to the person. They can change it themselves after signing in.`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Email">
              <input
                type="email"
                className={inputClass}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                autoComplete="off"
              />
            </Field>
            <Field label="Role" hint="Admin can manage users. User cannot.">
              <select className={inputClass} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Field label="Starting password">
              <div className="flex gap-2">
                <input
                  className={`${inputClass} font-mono`}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  autoComplete="off"
                />
                <Button type="button" variant="secondary" onClick={() => setForm({ ...form, password: suggestPassword() })}>
                  Generate
                </Button>
              </div>
            </Field>
          </div>
          <div className="mt-5 flex gap-2">
            <Button onClick={() => void create()} disabled={busy === 'create'}>
              {busy === 'create' && <Spinner />}
              Create user
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setShowForm(false)
                setForm(EMPTY)
              }}
            >
              Cancel
            </Button>
          </div>
        </Card>
      )}

      {editing && (
        <Card title={`Edit ${editing.email}`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <input className={inputClass} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </Field>
            <Field label="Role">
              <select className={inputClass} value={editRole} onChange={(e) => setEditRole(e.target.value as Role)}>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
          </div>
          <div className="mt-5 flex gap-2">
            <Button onClick={() => void saveEdit()} disabled={busy === 'edit'}>
              {busy === 'edit' && <Spinner />}
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </Card>
      )}

      {resetting && (
        <Card
          title={`Reset password for ${resetting.email}`}
          subtitle="Their current password stops working immediately. Pass the new one to them yourself."
        >
          <div className="max-w-md">
            <Field label="New password" hint={`At least ${MIN_PASSWORD} characters.`}>
              <div className="flex gap-2">
                <input
                  className={`${inputClass} font-mono`}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  autoComplete="off"
                />
                <Button type="button" variant="secondary" onClick={() => setResetPassword(suggestPassword())}>
                  Generate
                </Button>
              </div>
            </Field>
          </div>
          <div className="mt-5 flex gap-2">
            <Button onClick={() => void doReset()} disabled={busy === 'reset'}>
              {busy === 'reset' && <Spinner />}
              Reset password
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setResetting(null)
                setResetPassword('')
              }}
            >
              Cancel
            </Button>
          </div>
        </Card>
      )}

      <Card title={`${users.length} user${users.length === 1 ? '' : 's'}`}>
        {loading ? (
          <p className="text-sm text-ink-500">Loading…</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-ink-500">No users yet.</p>
        ) : (
          <div className="overflow-auto border border-hairline">
            <table className="w-full text-sm">
              <thead className="bg-shell">
                <tr className="text-left">
                  <th className="px-3 py-2 font-semibold">Name</th>
                  <th className="px-3 py-2 font-semibold">Email</th>
                  <th className="px-3 py-2 font-semibold">Role</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Last sign-in</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-hairline">
                    <td className="px-3 py-2 font-medium text-ink-900">{u.name}</td>
                    <td className="px-3 py-2 text-ink-700">{u.email}</td>
                    <td className="px-3 py-2 text-ink-700">{u.role === 'admin' ? 'Admin' : 'User'}</td>
                    <td className="px-3 py-2">
                      <span className={u.active ? 'text-leaf-700' : 'text-red-700'}>{u.active ? 'Active' : 'Disabled'}</span>
                    </td>
                    <td className="px-3 py-2 text-ink-400">{fmtDate(u.lastLoginAt)}</td>
                    <td className="space-x-3 px-3 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        className="text-xs text-brand-700 underline"
                        onClick={() => {
                          setEditing(u)
                          setEditName(u.name)
                          setEditRole(u.role)
                          setShowForm(false)
                          setResetting(null)
                          setError('')
                          setNotice('')
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="text-xs text-brand-700 underline"
                        onClick={() => {
                          setResetting(u)
                          setResetPassword('')
                          setShowForm(false)
                          setEditing(null)
                          setError('')
                          setNotice('')
                        }}
                      >
                        Reset password
                      </button>
                      <button
                        type="button"
                        disabled={busy === `toggle-${u.id}`}
                        className={`text-xs underline ${u.active ? 'text-red-700' : 'text-leaf-700'}`}
                        onClick={() => void toggleActive(u)}
                      >
                        {u.active ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-ink-400">
          Accounts are disabled, not deleted, so old campaigns keep their history. Passwords are stored as one-way hashes and cannot be viewed.
        </p>
      </Card>
    </div>
  )
}
