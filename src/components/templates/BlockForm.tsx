'use client'

import { useState } from 'react'

import { ImagePicker } from '@/components/library/ImagePicker'
import { Field, buttonClass, inputClass } from '@/components/ui'
import type { Align, Block } from '@/lib/blocks'

/** Edit form for one block. Fields marked data-ph accept the insert-placeholder menu. */
export function BlockForm({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  const set = (patch: Partial<Block>) => onChange({ ...block, ...patch } as Block)

  const alignField = (value: Align) => (
    <Field label="Align">
      <select className={inputClass} value={value} onChange={(e) => set({ align: e.target.value as Align })}>
        <option value="left">Left</option>
        <option value="center">Centre</option>
        <option value="right">Right</option>
      </select>
    </Field>
  )

  switch (block.type) {
    case 'heading':
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Heading" className="sm:col-span-3">
            <input data-ph className={inputClass} value={block.text} onChange={(e) => set({ text: e.target.value })} />
          </Field>
          {alignField(block.align)}
          <Field label="Size">
            <select
              className={inputClass}
              value={block.size}
              onChange={(e) => set({ size: e.target.value as 'large' | 'medium' })}
            >
              <option value="large">Large</option>
              <option value="medium">Medium</option>
            </select>
          </Field>
        </div>
      )
    case 'text':
      return (
        <div className="space-y-3">
          <Field label="Text" hint="Leave a blank line for a new paragraph.">
            <textarea
              data-ph
              rows={6}
              className={inputClass}
              value={block.text}
              onChange={(e) => set({ text: e.target.value })}
            />
          </Field>
          {alignField(block.align)}
        </div>
      )
    case 'image':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Image URL"
            hint="Must be a public https:// link, or recipients see a broken box. Or pick one from your Library."
            className="sm:col-span-2"
          >
            <ImageSrc value={block.src} onChange={(src, alt) => set(alt !== undefined && !block.alt ? { src, alt } : { src })} />
          </Field>
          <Field label="Alt text (shown if the image is blocked)">
            <input data-ph className={inputClass} value={block.alt} onChange={(e) => set({ alt: e.target.value })} />
          </Field>
          <Field label="Link when clicked (optional)">
            <input
              data-ph
              className={inputClass}
              placeholder="https://…"
              value={block.href}
              onChange={(e) => set({ href: e.target.value })}
            />
          </Field>
          <Field label="Width (px)">
            <input
              type="number"
              min={40}
              max={600}
              className={inputClass}
              value={block.width}
              onChange={(e) => set({ width: Number(e.target.value) })}
            />
          </Field>
          {alignField(block.align)}
        </div>
      )
    case 'button':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Button text">
            <input data-ph className={inputClass} value={block.label} onChange={(e) => set({ label: e.target.value })} />
          </Field>
          <Field label="Link" hint="https://, mailto: or a single {{placeholder}}.">
            <input data-ph className={inputClass} value={block.href} onChange={(e) => set({ href: e.target.value })} />
          </Field>
          {alignField(block.align)}
        </div>
      )
    case 'spacer':
      return (
        <Field label="Height (px)">
          <input
            type="number"
            min={4}
            max={120}
            className={inputClass}
            value={block.height}
            onChange={(e) => set({ height: Number(e.target.value) })}
          />
        </Field>
      )
    case 'footer':
      return (
        <Field
          label="Footer text"
          hint="Keep an unsubscribe line. A one-click unsubscribe link is added in a later step."
        >
          <textarea
            data-ph
            rows={4}
            className={inputClass}
            value={block.text}
            onChange={(e) => set({ text: e.target.value })}
          />
        </Field>
      )
    case 'divider':
      return <p className="text-sm text-ink-500">A thin horizontal line. Nothing to set.</p>
  }
}

export function blockSummary(block: Block): string {
  switch (block.type) {
    case 'heading':
      return block.text || '(empty)'
    case 'text':
    case 'footer':
      return (block.text || '(empty)').replace(/\s+/g, ' ').slice(0, 80)
    case 'image':
      return block.src || '(no image URL yet)'
    case 'button':
      return block.label
    case 'divider':
      return 'Line'
    case 'spacer':
      return `${block.height}px`
  }
}

/** The image address box with a "Choose from Library" button beside it. */
function ImageSrc({ value, onChange }: { value: string; onChange: (src: string, alt?: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-wrap gap-2">
      <input data-ph className={`${inputClass} min-w-0 flex-1`} placeholder="https://…" value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(true)}>
        Choose from Library
      </button>
      {open && (
        <ImagePicker
          onClose={() => setOpen(false)}
          onPick={(img) => {
            setOpen(false)
            onChange(img.url, img.asset.name)
          }}
        />
      )}
    </div>
  )
}
