'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'

import { useCategories } from '@/components/categories/CategoryPicker'
import { ZIcon, ZP } from '@/components/zc/icons'
import { PageHeader, ZButton } from '@/components/zc/ui'
import { Alert, Spinner } from '@/components/ui'
import { MAX_CATEGORY_DESCRIPTION, MAX_CATEGORY_NAME } from '@/lib/categoryConstants'
import type { CategorySummary } from '@/lib/categories'

const FIELD =
  'w-full rounded-lg border border-zc-line bg-white px-3 py-2 text-[14px] text-zc-text placeholder:text-zc-muted focus:border-zc-orange'

async function send(method: 'POST' | 'PATCH', body: Record<string, unknown>) {
  const res = await fetch('/api/categories', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not save the topic.')
  return data.category as { id: string; name: string; description?: string }
}

function TopicCard({
  topic,
  editing,
  busy,
  run,
}: {
  topic: CategorySummary
  editing: boolean
  busy: boolean
  run: (fn: () => Promise<string>) => Promise<void>
}) {
  const [name, setName] = useState(topic.name)
  const [description, setDescription] = useState(topic.description ?? '')
  // Start from the saved values each time editing is switched on, or the topic changes.
  useEffect(() => {
    setName(topic.name)
    setDescription(topic.description ?? '')
  }, [topic.name, topic.description, editing])
  const dirty = name.trim() !== topic.name || description.trim() !== (topic.description ?? '')

  async function save() {
    await run(async () => {
      await send('PATCH', { id: topic.id, name, description })
      return `Saved "${name.trim()}".`
    })
  }
  async function remove() {
    const msg = topic.contactCount
      ? `Delete the topic "${topic.name}"? It will be removed from ${topic.contactCount.toLocaleString('en-IN')} contact${topic.contactCount === 1 ? '' : 's'}. The contacts themselves are kept. This cannot be undone.`
      : `Delete the topic "${topic.name}"?`
    if (!confirm(msg)) return
    await run(async () => {
      const res = await fetch(`/api/categories?id=${encodeURIComponent(topic.id)}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not delete the topic.')
      return `Deleted "${topic.name}". Removed from ${data.removedFromContacts.toLocaleString('en-IN')} contact${data.removedFromContacts === 1 ? '' : 's'}.`
    })
  }

  return (
    <li className="rounded-2xl border border-zc-line bg-white px-4 py-[19px] transition-all duration-200 hover:border-brand-200 hover:shadow-[var(--shadow-card)]">
      {editing ? (
        <div className="space-y-2.5">
          <div className="grid gap-2.5 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[13px] text-zc-muted">Topic name</span>
              <input className={FIELD} value={name} maxLength={MAX_CATEGORY_NAME} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[13px] text-zc-muted">Description (optional)</span>
              <input className={FIELD} value={description} maxLength={MAX_CATEGORY_DESCRIPTION} onChange={(e) => setDescription(e.target.value)} placeholder="What kind of emails does this topic cover?" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ZButton disabled={busy || !dirty || !name.trim()} onClick={() => void save()}>
              Save
            </ZButton>
            <ZButton variant="ghost" disabled={busy} onClick={() => void remove()} className="text-red-700 hover:bg-red-50">
              <ZIcon d={ZP.trash} size={16} /> Delete
            </ZButton>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[16px] leading-[20px] text-zc-text">{topic.name}</p>
            <p className="mt-[3px] min-h-[15px] text-[12px] leading-[15px] text-zc-muted">{topic.description ?? ''}</p>
          </div>
          <Link href={`/contacts?topic=${encodeURIComponent(topic.id)}`} className="shrink-0 pt-0.5 text-[14px] whitespace-nowrap text-zc-link hover:underline" title="Show these contacts in All Contacts">
            {topic.contactCount.toLocaleString('en-IN')} contact{topic.contactCount === 1 ? '' : 's'}
          </Link>
        </div>
      )}
    </li>
  )
}

function TopicsInner() {
  const cats = useCategories()
  const params = useSearchParams()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Opened from the + menu at the top.
  useEffect(() => {
    if (params.get('add') === '1') {
      setAdding(true)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [params])

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setNotice(await fn())
      await cats.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    await run(async () => {
      const c = await send('POST', { name: newName, description: newDescription })
      setNewName('')
      setNewDescription('')
      setAdding(false)
      return `Topic "${c.name}" created.`
    })
  }

  return (
    <div>
      <PageHeader
        crumbs={[{ label: 'Contacts', href: '/contacts' }, { label: 'Manage Topics' }]}
        title="Manage Topics"
        titleText="Manage Topics"
        favourite={false}
        actions={
          <ZButton variant={editing ? 'primary' : 'outline'} onClick={() => setEditing((v) => !v)}>
            {editing ? 'Done' : 'Edit'}
          </ZButton>
        }
      />

      <div className="mx-auto w-full px-5 pt-[31px] pb-12 md:w-4/5 md:px-0">
        <section className="flex gap-4 rounded-2xl border border-zc-note-line bg-gradient-to-br from-zc-note to-lav-50/60 pt-5 pr-6 pb-5 pl-5" aria-labelledby="topics-how">
          <ZIcon d={ZP.bulb} size={32} className="mt-1 hidden shrink-0 text-zc-orange sm:block" strokeWidth={1.4} />
          <div>
            <h2 id="topics-how" className="text-[20px] leading-[24px] text-zc-text">
              How do topics work?
            </h2>
            <p className="mt-2.5 text-[14px] leading-[17px] text-zc-text">
              Topics let you label your contacts by the kind of emails they should receive, such as Clients or Vendors. Use a topic to filter your
              contacts under All Contacts, and to choose recipients when you create a campaign, so each message reaches the right people.
            </p>
          </div>
        </section>

        <div className="mt-[41px] md:ml-[100px]">
          {(error || notice || cats.error) && (
            <div className="mb-4 space-y-3">
              {error && <Alert tone="error">{error}</Alert>}
              {notice && <Alert tone="success">{notice}</Alert>}
              {cats.error && <Alert tone="error">{cats.error}</Alert>}
            </div>
          )}
          {!cats.loaded ? (
            <p className="flex items-center gap-2 text-[14px] text-zc-muted">
              <Spinner /> Loading topics…
            </p>
          ) : (
            <ul className="space-y-4">
              {cats.categories.map((c) => (
                <TopicCard key={c.id} topic={c} editing={editing} busy={busy} run={run} />
              ))}
              {cats.categories.length === 0 && <li className="text-[14px] text-zc-muted">No topics yet. Add one below.</li>}
            </ul>
          )}

          {adding ? (
            <div className="mt-6 space-y-2.5 rounded-2xl border border-zc-line bg-white p-4">
              <div className="grid gap-2.5 md:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[13px] text-zc-muted">Topic name</span>
                  <input
                    autoFocus
                    className={FIELD}
                    value={newName}
                    maxLength={MAX_CATEGORY_NAME}
                    placeholder="e.g. Auditors, Regulators, Event guests"
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && newName.trim() && void add()}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] text-zc-muted">Description (optional)</span>
                  <input
                    className={FIELD}
                    value={newDescription}
                    maxLength={MAX_CATEGORY_DESCRIPTION}
                    placeholder="What kind of emails does this topic cover?"
                    onChange={(e) => setNewDescription(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && newName.trim() && void add()}
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <ZButton disabled={busy || !newName.trim()} onClick={() => void add()}>
                  Save topic
                </ZButton>
                <ZButton
                  variant="ghost"
                  onClick={() => {
                    setAdding(false)
                    setNewName('')
                    setNewDescription('')
                  }}
                >
                  Cancel
                </ZButton>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="mt-10 flex items-center gap-2.5 text-[14px] text-zc-orange hover:text-zc-orange-hover">
              <span className="flex h-[15px] w-[15px] items-center justify-center rounded-full bg-zc-orange text-white">
                <ZIcon d={ZP.plus} size={11} strokeWidth={3} />
              </span>
              Add Topic
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ManageTopicsPage() {
  return (
    <Suspense fallback={null}>
      <TopicsInner />
    </Suspense>
  )
}
