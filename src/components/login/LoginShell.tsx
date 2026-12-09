import Link from 'next/link'
import type { ReactNode } from 'react'

import { Forest, LeafCluster, Sprig, Wordmark } from './NatureArt'

function Notices({ error, errorText, missing }: { error?: string; errorText: string; missing: string[] }) {
  return (
    <>
      {error && (
        <p role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {errorText}
        </p>
      )}
      {missing.length > 0 && (
        <p className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-left text-sm text-amber-900">
          Sign-in is not configured. Missing settings: <code>{missing.join(', ')}</code>. See the README, section
          &quot;Login&quot;.
        </p>
      )}
    </>
  )
}

interface ShellProps {
  error?: string
  errorText: string
  missing: string[]
  children: ReactNode
}

/** Standard staff sign-in: light, simple and welcoming. */
export function UserLoginShell({ error, errorText, missing, children }: ShellProps) {
  return (
    <div className="login-scope relative min-h-screen overflow-hidden bg-linear-to-b from-forest-50 via-white to-sand-100">
      <LeafCluster className="pointer-events-none absolute -top-6 -left-8 w-52 opacity-80 sm:w-72" />
      <Sprig className="pointer-events-none absolute top-8 -right-6 hidden w-36 opacity-70 sm:block md:w-48" flip />
      <Forest className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full sm:h-60" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-5 pt-16 pb-40 sm:pb-52">
        <Wordmark className="text-4xl" />
        <p className="mt-2 text-xs font-medium tracking-[0.18em] text-forest-700 uppercase">Email Campaigns</p>

        <div className="mt-8 w-full rounded-2xl border border-forest-100 bg-white/90 p-6 shadow-[0_10px_40px_-12px_rgba(53,107,46,0.35)] backdrop-blur sm:p-8">
          <h1 className="font-serif text-2xl text-forest-900">Welcome back</h1>
          <p className="mt-1.5 mb-6 text-sm text-ink-500">
            Sign in with the email and password given to you by the administrator.
          </p>
          <Notices error={error} errorText={errorText} missing={missing} />
          {children}
        </div>

        <p className="mt-6 text-sm text-bark-700">
          Administrator?{' '}
          <Link href="/admin/login" className="font-semibold text-forest-700 underline-offset-4 hover:underline">
            Use the admin sign-in
          </Link>
        </p>
      </div>
    </div>
  )
}

const ADMIN_POINTS = [
  'Accounts are created by an administrator. There is no self sign-up.',
  'Passwords are stored only as salted hashes, never as plain text.',
  'Sessions end automatically after 8 hours.',
]

/** Administrator sign-in: split layout, deep forest panel, formal wording. */
export function AdminLoginShell({ error, errorText, missing, children }: ShellProps) {
  return (
    <div className="login-scope min-h-screen bg-sand-50 lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative overflow-hidden bg-linear-to-br from-forest-900 via-forest-900 to-forest-800 px-6 pt-8 pb-28 text-white sm:px-10 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-14 lg:pt-14 lg:pb-14">
        <LeafCluster tone="dark" className="pointer-events-none absolute -top-8 -right-10 w-56 opacity-60 lg:w-80" />
        <Forest dark className="pointer-events-none absolute inset-x-0 bottom-0 h-32 w-full lg:h-64" />

        <div className="relative z-10">
          <Wordmark tone="light" className="text-3xl" />
          <p className="mt-2 text-xs font-medium tracking-[0.18em] text-forest-300 uppercase">Email Campaigns</p>
        </div>

        <div className="relative z-10 mt-8 max-w-md lg:mt-0">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-forest-100 uppercase">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z M9 12l2.2 2.2L15.5 10" />
            </svg>
            Restricted area
          </span>
          <h2 className="mt-4 font-serif text-3xl leading-tight sm:text-4xl">Administrator access</h2>
          <p className="mt-3 text-sm leading-relaxed text-forest-100/90">
            Manage users, roles and access for the Envirocare email campaign tool. Client data in this tool is
            confidential.
          </p>
          <ul className="mt-6 hidden space-y-3 text-sm text-forest-100 lg:block">
            {ADMIN_POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <svg viewBox="0 0 24 24" width="18" height="18" className="mt-0.5 shrink-0 text-forest-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 hidden text-xs text-forest-300 lg:block">
          Envirocare Labs — internal tool. Authorised personnel only.
        </p>
      </aside>

      <main className="relative z-10 -mt-20 flex items-start justify-center px-4 pb-10 sm:px-8 lg:mt-0 lg:items-center lg:px-14 lg:py-14">
        <Sprig className="pointer-events-none absolute right-0 bottom-0 hidden w-40 opacity-30 lg:block" />
        <div className="relative w-full max-w-md rounded-xl border border-sand-200 bg-white p-6 shadow-[0_12px_40px_-16px_rgba(23,51,25,0.45)] sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-forest-900 text-forest-100">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 017 0v3" />
              </svg>
            </span>
            <div>
              <h1 className="text-lg font-semibold text-ink-900">Administrator sign-in</h1>
              <p className="text-xs text-ink-500">Authorised administrators only</p>
            </div>
          </div>
          <hr className="my-5 border-sand-200" />
          <Notices error={error} errorText={errorText} missing={missing} />
          {children}
          <p className="mt-6 border-t border-sand-200 pt-4 text-center text-sm text-ink-500">
            Not an administrator?{' '}
            <Link href="/login" className="font-semibold text-forest-800 underline-offset-4 hover:underline">
              Go to the standard sign-in
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
