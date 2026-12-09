'use client'

import { useState } from 'react'

import { sendBlockMessage, type BaseUrlProblem } from '@/lib/baseUrlMessages'
import type { PreflightIssue } from '@/lib/types'
import { Alert, Button, Card, Field, Spinner, inputClass } from '@/components/ui'

import { IssueList } from './IssueList'
import { estimateDuration, type StepProps } from './state'

interface SendStepProps extends StepProps {
  onStarted: (runId: string) => void
  /** Saves the draft right now and returns the campaign id, so the run is linked to it. */
  getCampaignId: () => Promise<string | undefined>
  /** '' when fine; otherwise why the public web address is unusable for links. */
  baseUrlProblem: string
  /** Development mode: links point at this computer; only the sender's own domain may be mailed. */
  localLinks?: boolean
}

export function SendStep({ campaign, profiles, validation, onStarted, getCampaignId, baseUrlProblem, localLinks }: SendStepProps) {
  const [testTo, setTestTo] = useState('')
  const [testRow, setTestRow] = useState(0)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [testDone, setTestDone] = useState(false)

  const [acknowledged, setAcknowledged] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [showConfirm, setShowConfirm] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  const profile = profiles.find((p) => p.id === campaign.profileId)
  const rows = validation?.rows ?? []
  const summary = validation?.summary
  const issues = validation?.issues ?? []
  const devModeWarning: PreflightIssue[] = localLinks
    ? [
        {
          id: 'dev-mode-links',
          severity: 'warn',
          title: 'Development mode: links point at this computer',
          detail:
            'Open and click tracking and the Unsubscribe link only work when the email is opened on this computer. ' +
            "Sending is limited to addresses at your own sender domain. Set PUBLIC_BASE_URL to the public https address before mailing clients.",
        },
      ]
    : []
  const warnings = [...issues.filter((i) => i.severity === 'warn'), ...devModeWarning]

  // Everything that must be true before the Send button is live.
  const blockers: string[] = [
    ...(validation?.blockers ?? []),
    ...issues.filter((i) => i.severity === 'block').map((i) => `${i.title}: ${i.detail}`),
    // A real send needs a public https address, or open, click and unsubscribe links cannot work.
    ...(baseUrlProblem ? [sendBlockMessage(baseUrlProblem as BaseUrlProblem)] : []),
    ...(campaign.profileId ? [] : ['No sender profile selected.']),
    ...(campaign.subject.trim() ? [] : ['The subject line is empty.']),
    ...(campaign.campaignName.trim() ? [] : ['The campaign has no name.']),
    ...(campaign.html ? [] : ['No HTML template uploaded.']),
    ...(summary && summary.sendable > 0 ? [] : ['There are no sendable recipients.']),
  ]

  const canSend =
    blockers.length === 0 && (warnings.length === 0 || acknowledged) && !starting && testDone

  async function sendTest() {
    const row = rows[testRow]
    if (!row) return
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch('/api/send/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId: campaign.profileId,
          to: testTo,
          subject: campaign.subject,
          html: campaign.html,
          values: row.values,
          replyTo: campaign.replyTo || undefined,
          attachments: campaign.attachments,
        }),
      })
      const data = await res.json()
      if (data.ok) {
        setTestResult({ ok: true, message: data.message })
        setTestDone(true)
      } else {
        setTestResult({ ok: false, message: data.error ?? 'The test message failed to send.' })
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'The test message failed to send.',
      })
    } finally {
      setTesting(false)
    }
  }

  async function startSend() {
    setStarting(true)
    setError('')
    try {
      const campaignId = await getCampaignId()
      const res = await fetch('/api/send/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId,
          profileId: campaign.profileId,
          campaignName: campaign.campaignName,
          subject: campaign.subject,
          html: campaign.html,
          replyTo: campaign.replyTo || undefined,
          placeholders: campaign.placeholders,
          mapping: campaign.mapping,
          emailColumn: campaign.emailColumn,
          headers: campaign.headers,
          rows: campaign.rows,
          attachments: campaign.attachments,
          ratePerMinute: campaign.ratePerMinute,
          maxRetries: campaign.maxRetries,
          allowDuplicates: campaign.allowDuplicates,
          acknowledgedWarnings: true,
          trackEngagement: campaign.trackEngagement,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not start the send.')
      setShowConfirm(false)
      onStarted(data.runId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the send.')
    } finally {
      setStarting(false)
    }
  }

  return (
    <Card title="Test, then send">
      <div className="space-y-6">
        {/* --- Test send ---------------------------------------------------- */}
        <div>
          <h3 className="text-sm font-semibold text-ink-900">Send yourself a test first</h3>
          <p className="mt-1 mb-3 text-sm text-ink-500">
            Required. Open it in Outlook and on your phone before releasing the batch.
          </p>

          <div className="flex flex-wrap items-end gap-3">
            <Field label="Send to" className="min-w-64 flex-1">
              <input
                className={inputClass}
                type="email"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder={profile?.fromEmail || 'you@envirocare.co.in'}
              />
            </Field>
            <Field label="Using data from row">
              <select
                className={inputClass}
                value={testRow}
                onChange={(e) => setTestRow(Number(e.target.value))}
              >
                {rows.slice(0, 200).map((row, i) => (
                  <option key={row.rowNumber} value={i}>
                    Row {row.rowNumber} — {row.email || '(no address)'}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              variant="secondary"
              onClick={() => void sendTest()}
              disabled={testing || !testTo || !campaign.profileId || !campaign.subject || !rows.length}
            >
              {testing && <Spinner />}
              Send test
            </Button>
          </div>

          {testResult && (
            <div className="mt-3">
              <Alert tone={testResult.ok ? 'success' : 'error'}>{testResult.message}</Alert>
            </div>
          )}
        </div>

        {/* --- Readiness ---------------------------------------------------- */}
        <div className="border-t border-hairline pt-5">
          <h3 className="mb-3 text-sm font-semibold text-ink-900">Before sending</h3>

          {blockers.length > 0 && (
            <Alert tone="error" title="Not ready to send">
              <ul className="ml-4 list-disc space-y-1">
                {blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </Alert>
          )}

          {warnings.length > 0 && (
            <div className="mt-3 space-y-3">
              <IssueList issues={warnings} />
              <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                />
                <span className="text-amber-900">
                  I have read the warnings above and want to send anyway.
                </span>
              </label>
            </div>
          )}

          {!testDone && blockers.length === 0 && (
            <div className="mt-3">
              <Alert tone="info">
                Send a test message to yourself before the batch is unlocked.
              </Alert>
            </div>
          )}

          {error && (
            <div className="mt-3">
              <Alert tone="error">{error}</Alert>
            </div>
          )}

          <div className="mt-4">
            <Button variant="success" disabled={!canSend} onClick={() => setShowConfirm(true)}>
              Send to {summary?.sendable ?? 0} recipient
              {(summary?.sendable ?? 0) === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      </div>

      {/* --- Confirmation dialog -------------------------------------------- */}
      {showConfirm && summary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4">
          <div className="w-full max-w-lg border border-hairline bg-white">
            <div className="border-b-4 border-leaf-500 bg-brand-700 px-5 py-4">
              <h3 className="font-serif text-lg text-white">Confirm the send</h3>
            </div>
            <div className="space-y-4 px-5 py-5 text-sm">
              <dl className="space-y-2">
                <Row label="Campaign" value={campaign.campaignName} />
                <Row
                  label="From"
                  value={`${profile?.fromName ? `${profile.fromName} · ` : ''}${profile?.fromEmail ?? ''}`}
                />
                <Row label="Subject" value={campaign.subject} />
                <Row
                  label="Recipients"
                  value={`${summary.sendable.toLocaleString('en-IN')} will be sent`}
                />
                {summary.suppressed > 0 && (
                  <Row label="Suppressed" value={`${summary.suppressed} skipped (do-not-send)`} />
                )}
                {summary.blocked > 0 && (
                  <Row label="Blocked" value={`${summary.blocked} skipped (bad or duplicate)`} />
                )}
                <Row
                  label="Rate"
                  value={`${campaign.ratePerMinute}/min — ${estimateDuration(summary.sendable, campaign.ratePerMinute)}`}
                />
                {campaign.attachments.length > 0 && (
                  <Row label="Attachments" value={`${campaign.attachments.length} file(s)`} />
                )}
              </dl>

              <Alert tone="warn">
                This sends real email to real clients. It cannot be recalled once a message has
                left.
              </Alert>

              <Field label="Type SEND to confirm">
                <input
                  className={inputClass}
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="SEND"
                  autoFocus
                />
              </Field>

              <div className="flex justify-end gap-2 border-t border-hairline pt-4">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setShowConfirm(false)
                    setConfirmText('')
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="success"
                  disabled={confirmText.trim().toUpperCase() !== 'SEND' || starting}
                  onClick={() => void startSend()}
                >
                  {starting && <Spinner />}
                  Start sending
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-ink-400">{label}</dt>
      <dd className="font-medium text-ink-900">{value}</dd>
    </div>
  )
}
