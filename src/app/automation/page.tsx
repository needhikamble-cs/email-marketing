import Link from 'next/link'

import { GlobeArt } from '@/components/brand/Art'
import { PageTitle, Pill } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'

export const metadata = { title: 'Automation — Envirocare Email Campaigns' }

const PLANNED: { icon: string; title: string; text: string }[] = [
  { icon: ZP.calendar, title: 'Scheduled sends', text: 'Pick a date and time, and the campaign goes out by itself.' },
  { icon: ZP.automation, title: 'Follow-up emails', text: 'Send a second email to people who did not open the first one.' },
  { icon: ZP.users, title: 'Welcome emails', text: 'Send a message when someone is added to a list.' },
]

/** Automation does not exist yet. This page says so plainly: nothing here sends mail or changes data. */
export default function AutomationPage() {
  return (
    <div className="space-y-6">
      <PageTitle title="Automation" subtitle="Emails that send themselves, on a schedule or after an event." actions={<Pill tone="amber">Coming soon</Pill>} />

      <div className="relative overflow-hidden rounded-3xl border border-hairline bg-gradient-to-br from-white via-ice-50 to-ice-100 p-8 shadow-[var(--shadow-card)]">
        <GlobeArt className="pointer-events-none absolute top-0 right-0 hidden h-full w-[480px] max-w-[55%] opacity-90 md:block" />
        <div className="relative max-w-xl">
          <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Automation is not available yet</h2>
          <p className="mt-2 text-[15px] text-ink-500">
            Every campaign is sent by hand for now. Nothing on this page sends email or changes your contacts.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/campaigns/new" className="rounded-xl bg-gradient-to-r from-brand-700 to-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-95">
              Create a campaign
            </Link>
            <Link href="/" className="rounded-xl border border-brand-600/50 bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50">
              Duplicate an earlier campaign
            </Link>
          </div>
        </div>
      </div>

      <section>
        <h2 className="mb-3 text-[15px] font-bold text-ink-900">Planned</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {PLANNED.map((p) => (
            <div key={p.title} className="card p-5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-leaf-100 text-brand-600">
                <ZIcon d={p.icon} size={22} />
              </span>
              <h3 className="mt-3 text-[15px] font-bold text-ink-900">{p.title}</h3>
              <p className="mt-1 text-[13.5px] text-ink-500">{p.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-400">Dates are not fixed. Ask your administrator if one of these is urgent.</p>
      </section>
    </div>
  )
}
