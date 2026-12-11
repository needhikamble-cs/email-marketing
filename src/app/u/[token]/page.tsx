import { lookupUnsubscribe } from '@/lib/messages'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Unsubscribe | Envirocare Labs', robots: 'noindex, nofollow' }

/** a***@domain.com, so the page does not reveal a full address to whoever holds the link. */
function maskEmail(email: string) {
  const [name, domain] = email.split('@')
  if (!domain) return email
  return `${name.slice(0, 1)}${'*'.repeat(Math.max(2, name.length - 1))}@${domain}`
}

type Tone = 'success' | 'info' | 'warn'

const ICON: Record<Tone, { ring: string; path: string }> = {
  success: { ring: 'bg-leaf-100 text-leaf-700', path: 'M5 12.5l4.5 4.5L19 7.5' },
  info: { ring: 'bg-brand-50 text-brand-700', path: 'M12 8v.01M12 11v5' },
  warn: { ring: 'bg-amber-100 text-amber-800', path: 'M12 7v6M12 16.5v.01' },
}

/** Envirocare Labs branded frame shared by every state. No login, no staff navigation. */
function Shell({ tone, children }: { tone?: Tone; children: React.ReactNode }) {
  const icon = tone ? ICON[tone] : null
  return (
    <div className="mx-auto mt-10 w-full max-w-lg px-4 sm:mt-16">
      <div className="overflow-hidden border border-hairline bg-white shadow-sm">
        <div className="h-1.5 bg-gradient-to-r from-brand-700 to-leaf-500" />
        <div className="px-8 pt-8 pb-10 text-center">
          <p className="font-serif text-2xl text-brand-700">
            Envirocare <span className="text-leaf-500">Labs</span>
          </p>
          {icon && (
            <div className={`mx-auto mt-7 flex h-14 w-14 items-center justify-center rounded-full ${icon.ring}`}>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="icon-float" aria-hidden="true">
                <path d={icon.path} />
              </svg>
            </div>
          )}
          <div className="mt-6">{children}</div>
        </div>
        <div className="border-t border-hairline bg-shell px-8 py-3 text-center text-xs text-ink-400">
          Envirocare Labs · Thane, Mumbai
        </div>
      </div>
    </div>
  )
}

/**
 * PUBLIC unsubscribe page (no login). Opening it changes nothing; only the button
 * does, so link scanners cannot unsubscribe anyone. The state shown always comes
 * from the database, never from the address in the browser.
 */
export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ done?: string }>
}) {
  const { token } = await params
  const { done } = await searchParams

  if (token === 'test-preview') {
    return (
      <Shell tone="info">
        <h1 className="font-serif text-2xl text-ink-900">This is a test email.</h1>
        <p className="mt-3 text-sm text-ink-500">
          In a real campaign this page lets the recipient unsubscribe. Nothing is changed by test emails.
        </p>
      </Shell>
    )
  }

  let look: Awaited<ReturnType<typeof lookupUnsubscribe>>
  try {
    look = await lookupUnsubscribe(token)
  } catch {
    return (
      <Shell tone="warn">
        <h1 className="font-serif text-2xl text-ink-900">Something went wrong.</h1>
        <p className="mt-3 text-sm text-ink-500">
          Please try again in a few minutes, or reply to the email with the word UNSUBSCRIBE.
        </p>
      </Shell>
    )
  }

  if (look.state === 'invalid' || look.state === 'expired') {
    return (
      <Shell tone="warn">
        <h1 className="font-serif text-2xl text-ink-900">This unsubscribe link is invalid or has expired.</h1>
        <p className="mt-3 text-sm text-ink-500">
          To stop receiving our emails, reply to any of them with the word UNSUBSCRIBE and we will remove you.
        </p>
      </Shell>
    )
  }

  const masked = maskEmail(look.email ?? '')

  if (look.state === 'already') {
    const justNow = done === '1'
    return (
      <Shell tone={justNow ? 'success' : 'info'}>
        <h1 className="font-serif text-2xl text-ink-900">
          {justNow ? 'You are unsubscribed.' : 'You are already unsubscribed.'}
        </h1>
        {justNow && <p className="mt-2 text-base text-ink-700">We&apos;re sorry to see you go.</p>}
        <p className="mt-4 text-sm font-semibold text-ink-900">{masked}</p>
        <p className="mt-2 text-sm text-ink-500">
          You will no longer receive marketing emails from Envirocare Labs.
        </p>
        <p className="mt-6 text-xs text-ink-400">
          Unsubscribed by mistake? Reply to any of our earlier emails and we will add you back.
        </p>
      </Shell>
    )
  }

  return (
    <Shell>
      <h1 className="font-serif text-2xl text-ink-900">Unsubscribe from Envirocare Labs emails?</h1>
      <p className="mt-3 text-sm text-ink-500">
        Stop sending marketing emails to <strong className="text-ink-900">{masked}</strong>?
      </p>
      <form method="post" action={`/u/${token}/confirm`} className="mt-7">
        <input type="hidden" name="from" value="page" />
        <button
          type="submit"
          className="w-full rounded bg-brand-700 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-900"
        >
          Yes, unsubscribe me
        </button>
      </form>
      <p className="mt-4 text-xs text-ink-400">Changed your mind? Just close this page. Nothing has been changed.</p>
    </Shell>
  )
}
