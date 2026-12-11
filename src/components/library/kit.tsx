'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { Spinner, buttonClass, inputClass } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'

/** Small pieces every Library page shares, so the pages look and behave the same. */

// ---- dialogs -------------------------------------------------------------------------------

export function Modal({
  title,
  onClose,
  children,
  footer,
  size = 'md',
  bodyClassName = '',
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  bodyClassName?: string
}) {
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    box.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [onClose])

  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size]
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/45 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`card flex max-h-[92vh] w-full flex-col overflow-hidden outline-none ${width}`}>
        <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-brand-700 to-teal-600 px-5 py-3">
          <h2 id={titleId} className="min-w-0 truncate text-[15px] font-bold text-white">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25">
            <ZIcon d={ZP.close} size={16} strokeWidth={2.2} />
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto ${bodyClassName || 'p-5'}`}>{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-hairline bg-ice-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

/** Asks before anything is deleted. The red button names what will happen. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel = 'Delete',
  busy = false,
  danger = true,
  onConfirm,
  onCancel,
}: {
  title: ReactNode
  children: ReactNode
  confirmLabel?: string
  busy?: boolean
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal
      size="sm"
      title={title}
      onClose={busy ? () => {} : onCancel}
      footer={
        <>
          <button type="button" className={buttonClass('secondary')} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={buttonClass(danger ? 'danger' : 'primary')} onClick={onConfirm} disabled={busy}>
            {busy && <Spinner />} {confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-ink-700">{children}</div>
    </Modal>
  )
}

/** A dialog with one text box (new folder, rename, new category). */
export function PromptDialog({
  title,
  label,
  initial = '',
  confirmLabel = 'Save',
  maxLength = 60,
  busy = false,
  error,
  onSubmit,
  onCancel,
}: {
  title: ReactNode
  label: string
  initial?: string
  confirmLabel?: string
  maxLength?: number
  busy?: boolean
  error?: string
  onSubmit: (value: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(initial)
  const id = useId()
  return (
    <Modal
      size="sm"
      title={title}
      onClose={busy ? () => {} : onCancel}
      footer={
        <>
          <button type="button" className={buttonClass('secondary')} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form={`${id}-form`} className={buttonClass('primary')} disabled={busy || !value.trim()}>
            {busy && <Spinner />} {confirmLabel}
          </button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) onSubmit(value.trim())
        }}
      >
        <label htmlFor={id} className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-700 uppercase">
          {label}
        </label>
        <input id={id} autoFocus className={inputClass} value={value} maxLength={maxLength} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </form>
    </Modal>
  )
}

// ---- toolbar pieces ------------------------------------------------------------------------

export function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="relative min-w-0">
      <ZIcon d={ZP.search} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
      <input className={`${inputClass} w-full !rounded-full !pl-9 sm:w-64`} placeholder={placeholder} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export type ViewMode = 'grid' | 'list'

export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  const btn = (v: ViewMode, icon: string, label: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      aria-label={label}
      title={label}
      onClick={() => onChange(v)}
      className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${value === v ? 'bg-brand-700 text-white' : 'text-ink-500 hover:bg-ice-100'}`}
    >
      <ZIcon d={icon} size={17} />
    </button>
  )
  return (
    <div className="inline-flex items-center gap-0.5 rounded-full bg-white p-0.5 ring-1 ring-hairline" role="group" aria-label="View">
      {btn('grid', ZP.grid, 'Grid view')}
      {btn('list', ZP.list, 'List view')}
    </div>
  )
}

/** Remembers grid/list per page in this browser. It is only a display preference, so localStorage is fine. */
export function useViewMode(key: string, fallback: ViewMode = 'grid'): [ViewMode, (v: ViewMode) => void] {
  const [view, setView] = useState<ViewMode>(fallback)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`view:${key}`)
      if (saved === 'grid' || saved === 'list') setView(saved)
    } catch {
      /* private mode: keep the default */
    }
  }, [key])
  const set = useCallback(
    (v: ViewMode) => {
      setView(v)
      try {
        localStorage.setItem(`view:${key}`, v)
      } catch {
        /* ignore */
      }
    },
    [key],
  )
  return [view, set]
}

export function EmptyState({ icon = ZP.library, title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-leaf-100 to-ice-200 text-brand-600">
        <ZIcon d={icon} size={26} />
      </span>
      <p className="text-[15px] font-bold text-ink-900">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-ink-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** A short message that fades after a few seconds. `node` goes once at the end of the page. */
export function useToast() {
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'bad' } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const show = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    setMsg({ text, tone })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMsg(null), tone === 'bad' ? 7000 : 3500)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const node = (
    <div aria-live="polite" role="status" className="pointer-events-none fixed right-4 bottom-4 z-[60] max-w-sm">
      {msg && (
        <div className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-semibold shadow-[var(--shadow-pop)] ${msg.tone === 'ok' ? 'bg-brand-700 text-white' : 'bg-red-700 text-white'}`}>
          {msg.text}
        </div>
      )}
    </div>
  )
  return { show, node }
}

/** Copy to the clipboard, with a fallback for pages without clipboard permission. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}
