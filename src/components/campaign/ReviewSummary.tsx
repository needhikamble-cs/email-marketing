'use client'

import { Card, Stat } from '@/components/ui'

import { IssueList } from './IssueList'
import { estimateDuration, formatBytes, type StepProps } from './state'

/** One-glance summary shown at the top of the Review step. */
export function ReviewSummary({ campaign, profiles, validation }: StepProps) {
  const profile = profiles.find((p) => p.id === campaign.profileId)
  const summary = validation?.summary
  const attachmentBytes = campaign.attachments.reduce((sum, a) => sum + a.sizeBytes, 0)

  const facts: [string, string][] = [
    ['Campaign', campaign.campaignName || '—'],
    ['From', profile ? `${profile.label} (${profile.fromEmail})` : 'No sender chosen'],
    ['Subject', campaign.subject || '(no subject yet)'],
    ['Template', campaign.htmlFilename || '—'],
    ['Recipients from', campaign.sheetFilename || '—'],
    [
      'Attachments',
      campaign.attachments.length
        ? `${campaign.attachments.length} file(s), ${formatBytes(attachmentBytes)}`
        : 'None',
    ],
  ]

  return (
    <Card title="Review" subtitle="Check these details, then look through the preview below.">
      <div className="space-y-5">
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="flex gap-3">
              <dt className="w-32 shrink-0 text-ink-400">{k}</dt>
              <dd className="min-w-0 break-words font-semibold text-ink-900">{v}</dd>
            </div>
          ))}
        </dl>

        {summary && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Will send" value={summary.sendable} tone="text-leaf-600" />
            <Stat label="Blocked" value={summary.blocked} tone={summary.blocked ? 'text-red-700' : 'text-ink-400'} />
            <Stat label="Suppressed" value={summary.suppressed} tone={summary.suppressed ? 'text-amber-600' : 'text-ink-400'} />
            <Stat label="Estimated time" value={estimateDuration(summary.sendable, campaign.ratePerMinute)} />
          </div>
        )}

        {validation && validation.blockers.length > 0 && (
          <ul className="space-y-1 text-sm text-red-800">
            {validation.blockers.map((b) => (
              <li key={b} className="rounded border-l-4 border-red-600 bg-red-50 px-3 py-2">
                {b}
              </li>
            ))}
          </ul>
        )}
        <IssueList issues={validation?.issues ?? []} />
      </div>
    </Card>
  )
}
