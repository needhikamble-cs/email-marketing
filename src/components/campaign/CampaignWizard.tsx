'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { ComposeStep } from '@/components/campaign/ComposeStep'
import { PreviewStep } from '@/components/campaign/PreviewStep'
import { RecipientsStep } from '@/components/campaign/RecipientsStep'
import { ReviewSummary } from '@/components/campaign/ReviewSummary'
import { RunPanel } from '@/components/campaign/RunPanel'
import { SendStep } from '@/components/campaign/SendStep'
import { EMPTY_CAMPAIGN, type CampaignState, type ValidationState } from '@/components/campaign/state'
import { TemplateStep } from '@/components/campaign/TemplateStep'
import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'
import type { Campaign } from '@/lib/campaigns'
import type { SenderProfile } from '@/lib/types'

const STEPS = ['Setup', 'Template', 'Recipients', 'Review', 'Send'] as const
const AUTOSAVE_MS = 1200

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const hasContent = (c: CampaignState) =>
  Boolean(c.campaignName.trim() || c.html || c.rows.length || c.subject.trim() || c.sheetFilename)

export function CampaignWizard({ campaignId }: { campaignId: string }) {
  const router = useRouter()

  const [campaign, setCampaign] = useState<CampaignState>(EMPTY_CAMPAIGN)
  const [step, setStep] = useState(0)
  const [profiles, setProfiles] = useState<SenderProfile[]>([])
  const [validation, setValidation] = useState<ValidationState | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [warning, setWarning] = useState('')
  const [baseUrlProblem, setBaseUrlProblem] = useState('')
  const [localLinks, setLocalLinks] = useState(false)
  const [finished, setFinished] = useState<Campaign | null>(null)

  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState('')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [unsaved, setUnsaved] = useState(false)

  // The id this draft is saved under. Null until the first save of a new campaign.
  const idRef = useRef<string | null>(campaignId === 'new' ? null : campaignId)
  const campaignRef = useRef(campaign)
  const stepRef = useRef(step)
  const savedSigRef = useRef('')
  const savedRowsRef = useRef<Record<string, string>[] | null>(null)
  const lockedRef = useRef(false)
  const loadedRef = useRef(false)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())

  campaignRef.current = campaign
  stepRef.current = step

  const update = useCallback((patch: Partial<CampaignState>) => {
    setCampaign((prev) => ({ ...prev, ...patch }))
  }, [])

  // --- load: profiles, defaults, and the saved campaign ---------------------
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [profilesRes, configRes] = await Promise.all([
          fetch('/api/profiles').then((r) => r.json()),
          fetch('/api/config').then((r) => r.json()),
        ])
        const list: SenderProfile[] = profilesRes.profiles ?? []
        if (cancelled) return
        setProfiles(list)
        setBaseUrlProblem(configRes.baseUrlProblem ?? '')
        setLocalLinks(configRes.localLinks === true)

        let base: CampaignState = {
          ...EMPTY_CAMPAIGN,
          profileId: list.length === 1 ? list[0].id : '',
          ratePerMinute: configRes.defaults?.ratePerMinute ?? EMPTY_CAMPAIGN.ratePerMinute,
          maxRetries: configRes.defaults?.maxRetries ?? EMPTY_CAMPAIGN.maxRetries,
        }
        let startStep = 0

        if (idRef.current) {
          const res = await fetch(`/api/campaigns?id=${encodeURIComponent(idRef.current)}`)
          const data = await res.json()
          if (!res.ok) throw new Error(data.error ?? 'Could not open this campaign.')
          const saved: Campaign = data.campaign

          if (saved.status !== 'draft') {
            lockedRef.current = true
            if (saved.status === 'sending' && saved.runId) setRunId(saved.runId)
            else setFinished(saved)
            return
          }

          base = { ...base, ...(saved.state as Partial<CampaignState>), rows: [] }
          startStep = saved.step ?? 0

          if (base.categoryIds?.length) {
            // Category recipients are rebuilt now, so new contacts, unsubscribes and
            // do-not-send entries since the draft was saved are all reflected.
            const rowsRes = await fetch('/api/categories/recipients', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ categoryIds: base.categoryIds, placeholders: base.placeholders }),
            })
            const rowsData = await rowsRes.json()
            if (rowsRes.ok) {
              base.rows = rowsData.rows
              base.headers = rowsData.headers
              base.emailColumn = rowsData.emailColumn
              base.categoryIds = rowsData.categories.map((c: { id: string }) => c.id)
              savedRowsRef.current = rowsData.rows
              if (rowsData.missingCategoryIds.length > 0) {
                setWarning(
                  'A topic used by this draft has since been deleted. The recipients now come from the remaining topics.',
                )
              }
            } else {
              base = { ...base, categoryIds: [], rows: [], headers: [], mapping: {}, emailColumn: '' }
              setWarning('The topics this draft used are no longer available. Choose recipients again.')
              startStep = Math.min(startStep, 2)
            }
          } else if (base.listId) {
            // Rows of a list-based campaign are not stored; reload them from the list.
            const rowsRes = await fetch('/api/lists/rows', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: base.listId, placeholders: base.placeholders }),
            })
            const rowsData = await rowsRes.json()
            if (rowsRes.ok) {
              base.rows = rowsData.rows
              base.headers = rowsData.headers
              savedRowsRef.current = rowsData.rows
            } else {
              base = { ...base, listId: '', rows: [], headers: [], mapping: {}, emailColumn: '' }
              setWarning(
                'The contact list this draft used is no longer available. Choose recipients again.',
              )
              startStep = Math.min(startStep, 2)
            }
          } else {
            base.rows = data.rows ?? []
            savedRowsRef.current = base.rows
          }
        }

        if (cancelled) return
        const { rows: _rows, ...rest } = base
        savedSigRef.current = JSON.stringify({ state: rest, st: startStep })
        setCampaign(base)
        setStep(startStep)
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Could not open this campaign.')
      } finally {
        if (!cancelled) {
          loadedRef.current = true
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // --- auto-save -----------------------------------------------------------
  const doSave = useCallback(async (): Promise<string | undefined> => {
    if (lockedRef.current) return idRef.current ?? undefined
    const c = campaignRef.current
    const st = stepRef.current
    if (!idRef.current && !hasContent(c)) return undefined

    const { rows, ...state } = c
    const sig = JSON.stringify({ state, st })
    const rowsChanged = !c.listId && c.categoryIds.length === 0 && rows !== savedRowsRef.current
    if (sig === savedSigRef.current && !rowsChanged) {
      setUnsaved(false)
      return idRef.current ?? undefined
    }

    setSaveState('saving')
    try {
      const res = await fetch('/api/campaigns', {
        method: idRef.current ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: idRef.current ?? undefined,
          name: c.campaignName,
          step: st,
          state,
          rows: rowsChanged ? rows : undefined,
          recipientCount: rows.length,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save the draft.')
      if (!idRef.current) {
        idRef.current = data.campaign.id
        // Show the real address without reloading the page.
        window.history.replaceState(null, '', `/campaigns/${data.campaign.id}`)
      }
      savedSigRef.current = sig
      if (rowsChanged) savedRowsRef.current = rows
      setSaveState('saved')
      setSaveError('')
      setSavedAt(new Date())
      // Only "clean" if nothing changed while the request was in flight.
      setUnsaved(JSON.stringify({ state: (({ rows: _r, ...s }) => s)(campaignRef.current), st: stepRef.current }) !== sig)
    } catch (err) {
      setSaveState('error')
      setSaveError(err instanceof Error ? err.message : 'Could not save the draft.')
    }
    return idRef.current ?? undefined
  }, [])

  /** Saves right now (used before sending). Saves are queued so they never overlap. */
  const saveNow = useCallback(() => {
    const next = queueRef.current.then(doSave)
    queueRef.current = next.catch(() => {})
    return next
  }, [doSave])

  useEffect(() => {
    if (!loadedRef.current || lockedRef.current) return
    setUnsaved(true)
    const timer = setTimeout(() => void saveNow(), AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [campaign, step, saveNow])

  useEffect(() => {
    if (!unsaved) return
    const handler = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [unsaved])

  // --- live validation (unchanged behaviour) -------------------------------
  useEffect(() => {
    if (!campaign.html || campaign.rows.length === 0) {
      setValidation(null)
      return
    }
    const timer = setTimeout(() => {
      void fetch('/api/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          html: campaign.html,
          subject: campaign.subject,
          placeholders: campaign.placeholders,
          mapping: campaign.mapping,
          emailColumn: campaign.emailColumn,
          rows: campaign.rows,
          allowDuplicates: campaign.allowDuplicates,
        }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (!data.error) setValidation(data)
        })
        .catch(() => {})
    }, 350)
    return () => clearTimeout(timer)
  }, [
    campaign.html,
    campaign.subject,
    campaign.placeholders,
    campaign.mapping,
    campaign.emailColumn,
    campaign.rows,
    campaign.allowDuplicates,
  ])

  // --- step gating ---------------------------------------------------------
  const done = [
    Boolean(campaign.campaignName.trim() && campaign.profileId),
    Boolean(campaign.html),
    campaign.rows.length > 0 &&
      Boolean(campaign.emailColumn) &&
      campaign.placeholders.every((p) => campaign.mapping[p]),
    Boolean(validation && validation.summary.sendable > 0 && validation.blockers.length === 0),
    false,
  ]
  const needs = [
    'Give the campaign a name and choose a sender.',
    'Choose or upload a template.',
    'Choose recipients, and map every placeholder to a column.',
    'Fix the problems listed in the review.',
    '',
  ]
  const firstIncomplete = done.findIndex((d) => !d)
  const reachable = firstIncomplete === -1 ? STEPS.length - 1 : firstIncomplete

  // --- render --------------------------------------------------------------
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-500">
        <Spinner /> Opening campaign…
      </p>
    )
  }
  if (loadError) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{loadError}</Alert>
        <Link href="/" className="text-sm text-brand-700 hover:underline">
          ← Back to campaigns
        </Link>
      </div>
    )
  }
  if (finished) {
    return (
      <div className="space-y-4">
        <Alert tone="info" title={`"${finished.name}" has already been ${finished.status === 'sent' ? 'sent' : 'run'}`}>
          A sent campaign cannot be edited. Use <strong>Duplicate</strong> on the campaigns list to
          start a copy, or download its results from Send logs.
        </Alert>
        <div className="flex gap-3 text-sm">
          <Link href="/" className="text-brand-700 hover:underline">← Campaigns</Link>
          <Link href="/logs" className="text-brand-700 hover:underline">Send logs</Link>
        </div>
      </div>
    )
  }
  if (runId) {
    return <RunPanel runId={runId} onReset={() => router.push('/')} />
  }

  const stepProps = { campaign, update, profiles, validation }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-brand-700 hover:underline">
            ← All campaigns
          </Link>
          <h1 className="mt-1 font-serif text-2xl text-brand-700">
            {campaign.campaignName.trim() || 'New campaign'}
          </h1>
        </div>
        <div className="text-right text-sm" aria-live="polite">
          {saveState === 'saving' && (
            <span className="inline-flex items-center gap-2 text-ink-500">
              <Spinner /> Saving…
            </span>
          )}
          {saveState === 'saved' && !unsaved && savedAt && (
            <span className="text-leaf-700">
              Draft saved at {savedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {saveState === 'saved' && unsaved && <span className="text-ink-400">Unsaved changes…</span>}
          {saveState === 'error' && (
            <span className="text-red-700">
              Not saved: {saveError}{' '}
              <button type="button" className="font-semibold underline" onClick={() => void saveNow()}>
                Retry
              </button>
            </span>
          )}
          {saveState === 'idle' && (
            <span className="text-ink-400">Your draft is saved automatically.</span>
          )}
        </div>
      </div>

      {warning && <Alert tone="warn">{warning}</Alert>}

      {/* --- stepper ---------------------------------------------------------- */}
      <ol className="flex flex-wrap gap-2">
        {STEPS.map((label, i) => {
          const active = i === step
          const enabled = i <= reachable
          return (
            <li key={label}>
              <button
                type="button"
                disabled={!enabled}
                onClick={() => setStep(i)}
                className={`flex items-center gap-2 rounded border px-3 py-2 text-sm font-semibold ${
                  active
                    ? 'border-brand-700 bg-brand-700 text-white'
                    : enabled
                      ? 'border-hairline bg-white text-ink-700 hover:border-brand-700'
                      : 'border-hairline bg-shell text-ink-400'
                } disabled:cursor-not-allowed`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${
                    done[i] ? 'bg-leaf-600 text-white' : active ? 'bg-white/25' : 'bg-hairline'
                  }`}
                >
                  {done[i] ? '✓' : i + 1}
                </span>
                {label}
              </button>
            </li>
          )
        })}
      </ol>

      {!loading && profiles.length === 0 && step === 0 && (
        <Alert tone="warn" title="No sender profile yet">
          <Link href="/settings" className="font-semibold underline">
            Set up a sender profile
          </Link>{' '}
          and test the SMTP connection before building a campaign.
        </Alert>
      )}

      {/* --- step content ----------------------------------------------------- */}
      {step === 0 && (
        <>
          <Card title="Campaign" subtitle="Name it, and choose which account it is sent from.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Campaign name" hint="Only you see this. It appears in logs and reports.">
                <input
                  className={inputClass}
                  value={campaign.campaignName}
                  onChange={(e) => update({ campaignName: e.target.value })}
                  placeholder="Monthly regulatory update — Dec 2026"
                />
              </Field>
              <Field
                label="Send from"
                hint={
                  profiles.length === 0
                    ? 'No profiles configured.'
                    : 'Test the connection on the Sender profiles page if you have not already.'
                }
              >
                <select
                  className={inputClass}
                  value={campaign.profileId}
                  onChange={(e) => update({ profileId: e.target.value })}
                >
                  <option value="">— choose a sender —</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.fromEmail})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </Card>
          <ComposeStep {...stepProps} />
        </>
      )}
      {step === 1 && <TemplateStep campaign={campaign} update={update} />}
      {step === 2 && <RecipientsStep {...stepProps} />}
      {step === 3 && (
        <>
          <ReviewSummary {...stepProps} />
          <PreviewStep {...stepProps} />
        </>
      )}
      {step === 4 && (
        <SendStep
          {...stepProps}
          getCampaignId={saveNow}
          baseUrlProblem={baseUrlProblem}
          localLinks={localLinks}
          onStarted={(id) => {
            lockedRef.current = true
            setUnsaved(false)
            setRunId(id)
          }}
        />
      )}

      {/* --- navigation -------------------------------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
        <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
          ← Back
        </Button>
        {step < STEPS.length - 1 && (
          <div className="flex items-center gap-3">
            {!done[step] && <span className="text-sm text-ink-500">{needs[step]}</span>}
            <Button disabled={!done[step]} onClick={() => setStep(step + 1)}>
              Next: {STEPS[step + 1]} →
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
