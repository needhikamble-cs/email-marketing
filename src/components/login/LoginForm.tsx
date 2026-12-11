'use client'

import { useId, useState } from 'react'
import { useFormStatus } from 'react-dom'

type Variant = 'user' | 'admin'

const STYLES: Record<Variant, { input: string; button: string; link: string; panel: string }> = {
  user: {
    input: 'rounded-xl border-forest-200 bg-white focus:border-forest-600 focus:ring-forest-200',
    button: 'rounded-xl bg-forest-600 hover:bg-forest-700',
    link: 'text-forest-700 hover:text-forest-900',
    panel: 'rounded-xl border-forest-200 bg-forest-50 text-forest-900',
  },
  admin: {
    input: 'rounded-lg border-sand-200 bg-white focus:border-forest-700 focus:ring-forest-200',
    button: 'rounded-lg bg-forest-900 hover:bg-forest-800',
    link: 'text-forest-800 hover:text-forest-950',
    panel: 'rounded-lg border-sand-200 bg-sand-50 text-bark-900',
  },
}

const ICON_PROPS = {
  className: 'icon-float',
  viewBox: '0 0 24 24',
  width: 18,
  height: 18,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

function SubmitButton({ label, busyLabel, className }: { label: string; busyLabel: string; className: string }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className={`w-full px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors disabled:cursor-wait disabled:opacity-70 ${className}`}
    >
      {pending ? busyLabel : label}
    </button>
  )
}

/**
 * The email and password form. It posts to the same server action the page
 * always used (field names `email` and `password` are unchanged); this
 * component only adds show/hide password, a help panel and a busy state.
 */
export function LoginForm({
  action,
  variant,
}: {
  action: (formData: FormData) => void | Promise<void>
  variant: Variant
}) {
  const s = STYLES[variant]
  const [show, setShow] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const emailId = useId()
  const passId = useId()
  const helpId = useId()

  const inputBase = `w-full border py-3 pr-3 pl-10 text-base text-ink-900 shadow-sm outline-none placeholder:text-ink-400 focus:ring-2 ${s.input}`

  return (
    <form action={action} className="space-y-5">
      <div>
        <label htmlFor={emailId} className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
          Email
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-400">
            <svg {...ICON_PROPS}>
              <path d="M4 6h16v12H4z M4 7l8 6 8-6" />
            </svg>
          </span>
          <input
            id={emailId}
            name="email"
            type="email"
            required
            autoComplete="username"
            autoFocus
            placeholder="name@company.com"
            className={inputBase}
          />
        </div>
      </div>

      <div>
        <label htmlFor={passId} className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
          Password
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-400">
            <svg {...ICON_PROPS}>
              <path d="M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 017 0v3" />
            </svg>
          </span>
          <input
            id={passId}
            name="password"
            type={show ? 'text' : 'password'}
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            className={`${inputBase} pr-12`}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Hide password' : 'Show password'}
            aria-pressed={show}
            className="absolute inset-y-0 right-1.5 my-1.5 flex w-9 items-center justify-center rounded-md text-ink-500 hover:bg-forest-50 hover:text-forest-800"
          >
            {show ? (
              <svg {...ICON_PROPS}>
                <path d="M3 3l18 18 M10.6 6.2A9.6 9.6 0 0112 6c5 0 8.5 4 9.5 6a13 13 0 01-2.7 3.4 M6.5 7.6A13 13 0 002.5 12c1 2 4.5 6 9.5 6 1.5 0 2.8-.4 4-.9 M9.9 10a3 3 0 004.1 4.1" />
              </svg>
            ) : (
              <svg {...ICON_PROPS}>
                <path d="M2.5 12C3.5 10 7 6 12 6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6z M12 15a3 3 0 100-6 3 3 0 000 6z" />
              </svg>
            )}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          aria-expanded={helpOpen}
          aria-controls={helpId}
          className={`rounded text-sm font-medium underline-offset-4 hover:underline ${s.link}`}
        >
          Forgot password?
        </button>
      </div>

      <div id={helpId} hidden={!helpOpen} className={`border px-4 py-3 text-sm leading-relaxed ${s.panel}`}>
        {variant === 'admin' ? (
          <>
            <p className="font-semibold">Resetting an administrator password</p>
            <p className="mt-1">
              Another administrator can set a new password for you on the Users page. If you are the only administrator,
              ask your developer or IT team to reset it (see the README, section &quot;Login&quot;).
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold">Need a new password?</p>
            <p className="mt-1">
              Ask your administrator to set a temporary password for you. After you sign in, you can choose your own
              under Account, Change password.
            </p>
          </>
        )}
      </div>

      <SubmitButton
        label={variant === 'admin' ? 'Sign in securely' : 'Sign in'}
        busyLabel="Signing in…"
        className={s.button}
      />
    </form>
  )
}
