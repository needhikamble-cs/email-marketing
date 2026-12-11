'use client'

import Link from 'next/link'

import { PageHeader, zButtonClass } from '@/components/zc/ui'
import { ZIcon, ZP } from '@/components/zc/icons'

/**
 * SMS campaign reports.
 *
 * This app sends email only: there is no SMS provider connected and no SMS records in the database, so
 * there is nothing true to report. The page says so instead of showing made-up numbers. When SMS sending
 * is added, its sent / delivered / failed records are what this page should read.
 */
export default function SmsReportsPage() {
  return (
    <div>
      <PageHeader crumbs={[{ label: 'Reports', href: '/reports/sent' }, { label: 'SMS Campaign-based Reports' }]} title="SMS Campaign-based Reports" titleText="SMS Campaign-based Reports" titleSize={20} />
      <div className="px-5 py-12">
        <div className="mx-auto flex max-w-xl flex-col items-center text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <ZIcon d={ZP.feedback} size={30} strokeWidth={1.5} />
          </span>
          <h2 className="text-xl font-bold text-ink-900">No SMS campaigns to report</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-500">
            Envirocare Email Campaigns sends email only. No SMS service is connected, and no text message has ever been sent from here, so there are no SMS results to show.
            This page does not show example numbers on purpose.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-500">
            If SMS sending is added later, its sent, delivered and failed results will be reported on this page.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/reports/sent" className={zButtonClass('primary')}>View email campaign reports</Link>
            <Link href="/reports/campaigns" className={zButtonClass('outline')}>Campaign-based Reports</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
