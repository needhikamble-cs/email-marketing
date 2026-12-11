'use client'

import { useMemo } from 'react'

import { TemplateGallery, type GalleryItem } from '@/components/library/TemplateGallery'
import { compileBlocks } from '@/lib/blocks'
import { STARTERS } from '@/lib/templateStarters'

export default function BasicTemplatesPage() {
  const items = useMemo<GalleryItem[]>(
    () =>
      STARTERS.map((s) => {
        const blocks = s.blocks()
        return {
          key: s.key,
          name: s.name,
          category: s.category,
          subject: s.subject,
          blurb: s.blurb,
          html: compileBlocks(blocks, s.settings),
          payload: { name: s.name, subject: s.subject, category: s.category, mode: 'blocks', blocks, settings: s.settings },
        }
      }),
    [],
  )
  return (
    <TemplateGallery
      title="Basic Templates"
      subtitle="Simple, ready-to-use layouts. Pick one and change the text, colours and blocks in the visual editor."
      items={items}
      noun="basic templates"
    />
  )
}
