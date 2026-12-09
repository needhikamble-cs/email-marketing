'use client'

import { signOut } from 'next-auth/react'

import { Menu, MenuItem } from '@/components/lists/Menu'
import { ZIcon, ZP } from '@/components/zc/icons'

export interface SessionUser {
  name: string
  email: string
  role: 'admin' | 'user'
}

/** The round avatar at the top right. Opens who is signed in, change password and sign out. Hidden when there is no session (e.g. dev bypass). */
export function UserMenu({ user }: { user: SessionUser | null }) {
  if (!user) return null
  const name = user.name || user.email
  return (
    <Menu
      align="right"
      ariaLabel={`Account: ${name}`}
      menuClassName="w-64"
      className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#dcdde1] text-white hover:bg-[#cfd1d6]"
      label={<ZIcon d={ZP.person} size={22} strokeWidth={0} className="fill-white" />}
    >
      {(close) => (
        <>
          <div className="border-b border-zc-hairline px-4 pt-2 pb-3">
            <p className="truncate text-[14px] font-bold text-zc-text" title={name}>
              {name}
            </p>
            <p className="truncate text-[13px] text-zc-muted" title={user.email}>
              {user.email}
            </p>
            {user.role === 'admin' && <p className="mt-1 text-xs text-zc-muted">Administrator</p>}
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
