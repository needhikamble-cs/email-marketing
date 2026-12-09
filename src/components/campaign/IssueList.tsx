'use client'

import type { PreflightIssue } from '@/lib/types'

/** Renders preflight findings, blockers first. */
export function IssueList({ issues }: { issues: PreflightIssue[] }) {
  if (issues.length === 0) return null

  const ordered = [...issues].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === 'block' ? -1 : 1,
  )

  return (
    <ul className="space-y-2">
      {ordered.map((issue) => (
        <li
          key={issue.id}
          className={`rounded border-l-4 px-3 py-2 text-sm ${
            issue.severity === 'block'
              ? 'border-red-600 bg-red-50 text-red-900'
              : 'border-amber-500 bg-amber-50 text-amber-900'
          }`}
        >
          <p className="font-semibold">
            {issue.severity === 'block' ? 'Must fix — ' : 'Check — '}
            {issue.title}
          </p>
          <p className="mt-0.5 leading-relaxed">{issue.detail}</p>
        </li>
      ))}
    </ul>
  )
}
