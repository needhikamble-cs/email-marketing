'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

import { ZIcon, ZP } from './icons'

/** Shared building blocks for the Zoho-style pages: buttons, page header, filter panel pieces. */

// --- Buttons ---------------------------------------------------------------------------------

export type ZVariant = 'primary' | 'outline' | 'ghost' | 'danger'

const Z_BASE =
  'inline-flex h-[35px] items-center justify-center gap-1.5 rounded-lg px-4 text-[14px] whitespace-nowrap transition-all duration-200 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0'
const Z_VARIANT: Record<ZVariant, string> = {
  primary: 'bg-zc-orange text-white hover:bg-zc-orange-hover',
  outline: 'border border-zc-orange bg-white px-[14px] text-zc-orange hover:bg-zc-orange-soft',
  ghost: 'text-zc-text-2 hover:bg-zc-hover',
  danger: 'bg-red-600 text-white hover:bg-red-700',
}

/** Class names for a button look, so links and menu triggers can share it. */
export const zButtonClass = (variant: ZVariant = 'primary', extra = '') => `${Z_BASE} ${Z_VARIANT[variant]} ${extra}`

export function ZButton({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ZVariant }) {
  return <button type="button" {...props} className={zButtonClass(variant, className)} />
}

// --- Favourite pages (kept in this browser) --------------------------------------------------

const FAV_KEY = 'envirocare.favouritePages'
const FAV_EVENT = 'envirocare-favourites'
export interface FavPage {
  href: string
  title: string
}

function readFavs(): FavPage[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(FAV_KEY) ?? '[]')
    return Array.isArray(v)
      ? v.filter((p): p is FavPage => typeof p?.href === 'string' && typeof p?.title === 'string')
      : []
  } catch {
    return []
  }
}

/** Pages the person marked with the heart. Stored in this browser only, so each person has their own. */
export function useFavouritePages() {
  const [pages, setPages] = useState<FavPage[]>([])
  useEffect(() => {
    const sync = () => setPages(readFavs())
    sync()
    window.addEventListener('storage', sync)
    window.addEventListener(FAV_EVENT, sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener(FAV_EVENT, sync)
    }
  }, [])
  const save = useCallback((next: FavPage[]) => {
    try {
      window.localStorage.setItem(FAV_KEY, JSON.stringify(next))
    } catch {
      /* private mode: the heart simply will not stick */
    }
    window.dispatchEvent(new Event(FAV_EVENT))
  }, [])
  const has = useCallback((href: string) => pages.some((p) => p.href === href), [pages])
  const toggle = useCallback(
    (page: FavPage) => save(readFavs().some((p) => p.href === page.href) ? readFavs().filter((p) => p.href !== page.href) : [...readFavs(), page]),
    [save],
  )
  const remove = useCallback((href: string) => save(readFavs().filter((p) => p.href !== href)), [save])
  return { pages, has, toggle, remove }
}

function FavouriteToggle({ title }: { title: string }) {
  const pathname = usePathname()
  const favs = useFavouritePages()
  const on = favs.has(pathname)
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => favs.toggle({ href: pathname, title })}
      title={on ? 'Remove this page from your favourites' : 'Add this page to your favourites (kebab menu at the top right)'}
      className="flex items-center gap-2.5 text-[14px] text-zc-text hover:text-zc-orange"
    >
      {on ? 'Favourite' : 'Favourite this?'}
      <ZIcon d={ZP.heart} size={19} className={on ? 'fill-red-500 text-red-500' : ''} />
    </button>
  )
}

// --- Page header: breadcrumb row + title row -------------------------------------------------

export interface Crumb {
  label: string
  href?: string
}

export function PageHeader({
  crumbs,
  title,
  actions,
  titleText,
  titleSize = 22,
  compact = false,
  favourite = true,
}: {
  crumbs: Crumb[]
  title: ReactNode
  actions?: ReactNode
  /** Plain-text title, used as the name of the page in the favourites menu. */
  titleText: string
  /** Font size of the title in pixels. */
  titleSize?: 20 | 22
  /** A slightly shorter title row (the Lists page). */
  compact?: boolean
  favourite?: boolean
}) {
  return (
    <header>
      <div className="flex h-[28px] items-center justify-between border-b border-zc-hairline px-5 text-[12px]">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5">
          {crumbs.map((c, i) => (
            <span key={c.label} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-zc-text">›</span>}
              {c.href && i < crumbs.length - 1 ? (
                <Link href={c.href} className="text-zc-text hover:text-zc-orange">
                  {c.label}
                </Link>
              ) : (
                <span className="text-[#808586]">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        {favourite && <FavouriteToggle title={titleText} />}
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-3 border-b border-zc-hairline px-5 ${compact ? 'min-h-[48px] pb-[9px]' : 'min-h-[51px] pb-2'}`}>
        <div className={`leading-none font-bold tracking-tight text-zc-text ${titleSize === 20 ? 'text-[20px]' : 'text-[22px]'}`}>{title}</div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </header>
  )
}

// --- Filter panel pieces ---------------------------------------------------------------------

/** One filter: a checkbox that switches it on and reveals its choices. */
export function FilterSection({
  label,
  checked,
  onChange,
  children,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
  children?: ReactNode
}) {
  return (
    <div className="py-[9px]">
      <label className="flex h-5 cursor-pointer items-center gap-2.5 text-[16px] text-zc-muted">
        <input type="checkbox" className="zc-check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
      {checked && children && <div className="mt-2">{children}</div>}
    </div>
  )
}

export interface ChipOption {
  id: string
  label: string
}

/**
 * A box of chips for the choices made so far. Click the box (or the + button) to pick more from a
 * drop-down of what is left.
 */
export function ChipSelect({
  options,
  value,
  onChange,
  ariaLabel,
  emptyText = 'Nothing to choose yet.',
}: {
  options: ChipOption[]
  value: string[]
  onChange: (ids: string[]) => void
  ariaLabel: string
  emptyText?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const byId = new Map(options.map((o) => [o.id, o.label]))
  const left = options.filter((o) => !value.includes(o.id))
  return (
    <div ref={ref} className="relative">
      <div
        className="flex min-h-[73px] cursor-pointer flex-wrap content-start items-start gap-2 rounded-lg border border-zc-line p-2.5"
        onClick={() => setOpen(true)}
      >
        {value.map((id) => (
          <span key={id} className="inline-flex h-[22px] items-center gap-1.5 rounded-full bg-zc-chip pr-1.5 pl-2.5 text-[14px] text-zc-text">
            {byId.get(id) ?? id}
            <button
              type="button"
              aria-label={`Remove ${byId.get(id) ?? id}`}
              className="flex h-4 w-4 items-center justify-center rounded-full text-zc-muted hover:bg-white hover:text-zc-text"
              onClick={(e) => {
                e.stopPropagation()
                onChange(value.filter((v) => v !== id))
              }}
            >
              <ZIcon d={ZP.close} size={11} strokeWidth={2.2} />
            </button>
          </span>
        ))}
        <button
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation()
            setOpen((o) => !o)
          }}
          className="flex h-[22px] items-center rounded-full px-2 text-[13px] text-zc-muted hover:text-zc-orange"
        >
          {value.length === 0 ? 'Select…' : '+ Add'}
        </button>
      </div>
      {open && (
        <ul role="listbox" aria-label={ariaLabel} className="zc-scroll absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-zc-line bg-white py-1 shadow-lg">
          {left.length === 0 && <li className="px-3 py-2 text-[14px] text-zc-muted">{options.length === 0 ? emptyText : 'Everything is already chosen.'}</li>}
          {left.map((o) => (
            <li key={o.id} role="option" aria-selected={false}>
              <button
                type="button"
                className="block w-full px-3 py-1.5 text-left text-[14px] text-zc-text hover:bg-zc-hover"
                onClick={() => {
                  onChange([...value, o.id])
                  setOpen(false)
                }}
              >
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// --- Paging ----------------------------------------------------------------------------------

export function Pager({
  page,
  pages,
  total,
  pageSize,
  onPage,
  onPageSize,
  noun,
}: {
  page: number
  pages: number
  total: number
  pageSize: number
  onPage: (p: number) => void
  onPageSize?: (n: number) => void
  noun: string
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <div className="flex flex-wrap items-center gap-4 px-4 py-3 text-[14px] text-zc-text-2">
      <span>
        {from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')} of {total.toLocaleString('en-IN')} {noun}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" className="rounded-lg px-3 py-1 hover:bg-zc-hover disabled:opacity-40" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span className="px-1">
          Page {page} of {pages}
        </span>
        <button type="button" className="rounded-lg px-3 py-1 hover:bg-zc-hover disabled:opacity-40" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
      {onPageSize && (
        <label className="ml-auto flex items-center gap-2">
          Rows per page
          <select className="rounded-lg border border-zc-line bg-white px-2 py-1" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
            {[25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
