'use client'

import { signOut } from 'next-auth/react'

import { Menu, MenuItem } from '@/components/lists/Menu'

export interface SessionUser {
  name: string
  email: string
  role: 'admin' | 'user'
}

/** First name for greetings; falls back to the part of the email before the @. */
export function firstNameOf(user: SessionUser | null): string {
  if (!user) return ''
  const n = user.name.trim().split(/\s+/)[0]
  if (n) return n
  const local = user.email.split('@')[0] ?? ''
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : ''
}

const initialsOf = (user: SessionUser) => {
  const parts = (user.name.trim() || user.email.split('@')[0] || '?').split(/[\s._-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')).toUpperCase()
}

/** The avatar at the top right. Opens who is signed in, change password and sign out. Hidden when there is no session (e.g. dev bypass). */
export function UserMenu({ user }: { user: SessionUser | null }) {
  if (!user) return null
  const name = user.name || user.email
  return (
    <Menu
      align="right"
      ariaLabel={`Account: ${name}`}
      menuClassName="w-64 !rounded-xl !border-hairline !shadow-[var(--shadow-pop)]"
      className="flex h-10 items-center gap-2 rounded-full py-1 pr-2 pl-1 hover:bg-ice-100"
      label={
        <>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 text-[12px] font-bold text-white">
            {initialsOf(user)}
          </span>
          <span className="hidden max-w-[120px] truncate text-left text-[13px] leading-tight font-semibold text-ink-900 md:block">
            {firstNameOf(user)}
            <span className="block text-[11px] font-medium text-ink-400">{user.role === 'admin' ? 'Admin' : 'User'}</span>
          </span>
        </>
      }
    >
      {(close) => (
        <>
          <div className="border-b border-hairline px-4 pt-2 pb-3">
            <p className="truncate text-[14px] font-bold text-ink-900" title={name}>
              {name}
            </p>
            <p className="truncate text-[13px] text-ink-500" title={user.email}>
              {user.email}
            </p>
            {user.role === 'admin' && <p className="mt-1 text-xs text-ink-400">Administrator</p>}
          </div>
          <MenuItem to="/account" onClick={close}>
            Change password
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              void signOut({ redirectTo: '/login' })
            }}
          >
            Sign out
          </MenuItem>
        </>
      )}
    </Menu>
  )
}
