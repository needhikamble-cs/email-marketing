'use client'

import { useEffect, type ReactNode } from 'react'

/** A centred dialog. Closes on Escape or a click on the dark backdrop. */
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-ink-900/50 px-4 py-10"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} border border-hairline bg-white shadow-xl`}>
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 className="font-serif text-lg text-brand-700">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="text-xl leading-none text-ink-400 hover:text-ink-900">
            ×
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-hairline bg-shell px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}
