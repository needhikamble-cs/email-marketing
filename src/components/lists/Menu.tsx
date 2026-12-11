'use client'

import Link from 'next/link'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { iconMotion } from '@/components/zc/icons'

/** Small icons used by the Manage Lists page. */
export function Icon({ d, size = 18, className = '' }: { d: string; size?: number; className?: string }) {
  const motion = iconMotion(useId() + d, size)
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`${motion.className} ${className}`.trim()} style={motion.style} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export const ICON_PATHS = {
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
  chevron: 'M6 9l6 6 6-6',
  heart: 'M12 20.5s-7.5-4.6-9.3-9.3C1.5 8 3.4 5 6.5 5c2 0 3.6 1.1 5.5 3.1C13.9 6.1 15.5 5 17.5 5c3.1 0 5 3 3.8 6.2-1.8 4.7-9.3 9.3-9.3 9.3z',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6L6 18',
} as const

/**
 * A button that opens a dropdown. Closes on a click outside, on Escape, and when an item is chosen
 * (items call `close`).
 */
export function Menu({
  label,
  className = '',
  menuClassName = '',
  align = 'left',
  fixed = false,
  children,
  ariaLabel,
}: {
  label: ReactNode
  className?: string
  menuClassName?: string
  align?: 'left' | 'right'
  /** Position the drop-down relative to the window, so a table or scroll box cannot clip it. */
  fixed?: boolean
  ariaLabel?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number } | null>(null)

  // A window-positioned menu that would run off the bottom opens upwards instead (or is pulled up
  // to fit), so every item stays visible and clickable.
  useLayoutEffect(() => {
    if (!open || !fixed || !pos || !panel.current || !ref.current) return
    const h = panel.current.offsetHeight
    const r = ref.current.getBoundingClientRect()
    const room = window.innerHeight - 8
    if (pos.top + h > room) {
      const above = r.top - h - 4
      const top = above >= 8 ? above : Math.max(8, room - h)
      if (top !== pos.top) setPos({ ...pos, top })
    }
  }, [open, fixed, pos])

  useEffect(() => {
    if (!open) return
    if (fixed && ref.current) {
      const r = ref.current.getBoundingClientRect()
      setPos({ top: r.bottom + 4, ...(align === 'right' ? { right: window.innerWidth - r.right } : { left: r.left }) })
    }
    // Scrolling the page closes the menu (it would drift); scrolling inside the menu itself does not.
    // A scroll that was already under way when the menu opened (the page scrolling the button into view) is not a reason to close it.
    const openedAt = performance.now()
    const close = (e?: Event) => {
      if (!fixed) return
      if (e?.type === 'scroll' && performance.now() - openedAt < 200) return
      if (e?.target instanceof Node && ref.current?.contains(e.target)) return
      setOpen(false)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, fixed, align])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        {label}
      </button>
      {open && (
        <div
          role="menu"
          ref={panel}
          style={fixed ? { position: 'fixed', ...(pos ?? { top: -9999 }) } : undefined}
          className={`z-30 min-w-52 rounded-lg border border-zc-line bg-white py-1 shadow-lg ${fixed ? '' : `absolute mt-1 ${align === 'right' ? 'right-0' : 'left-0'}`} ${menuClassName}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuItem({
  onClick,
  href,
  to,
  disabled,
  danger,
  children,
  hint,
}: {
  onClick?: () => void
  /** A plain link (downloads, other sites). */
  href?: string
  /** An in-app page: navigates without reloading. */
  to?: string
  disabled?: boolean
  danger?: boolean
  children: ReactNode
  hint?: string
}) {
  const cls = `block w-full px-4 py-2 text-left text-sm ${
    disabled ? 'cursor-not-allowed text-ink-400' : danger ? 'text-red-700 hover:bg-red-50' : 'text-zc-text hover:bg-zc-hover'
  }`
  if (to && !disabled) {
    return (
      <Link role="menuitem" href={to} className={cls} onClick={onClick}>
        {children}
      </Link>
    )
  }
  if (href && !disabled) {
    return (
      <a role="menuitem" href={href} className={cls} onClick={onClick}>
        {children}
      </a>
    )
  }
  return (
    <button role="menuitem" type="button" disabled={disabled} className={cls} onClick={onClick} title={hint}>
      {children}
      {disabled && hint && <span className="block text-xs text-ink-400">{hint}</span>}
    </button>
  )
}

export function MenuHeading({ children }: { children: ReactNode }) {
  return <p className="px-4 pt-2 pb-1 text-xs font-semibold tracking-wide text-ink-400 uppercase">{children}</p>
}
