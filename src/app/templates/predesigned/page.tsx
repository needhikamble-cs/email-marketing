'use client'

import { useMemo } from 'react'

import { TemplateGallery, type GalleryItem } from '@/components/library/TemplateGallery'
import { PREDESIGNED } from '@/lib/predesignedTemplates'

export default function PredesignedTemplatesPage() {
  const items = useMemo<GalleryItem[]>(
    () =>
      PREDESIGNED.map((p) => ({
        key: p.key,
        name: p.name,
        category: p.category,
        subject: p.subject,
        blurb: p.blurb,
        html: p.html,
        // Saved as HTML exactly as written, so the design is kept character for character.
        payload: { name: p.name, subject: p.subject, category: p.category, mode: 'html', html: p.html },
      })),
    [],
  )
  return (
    <TemplateGallery
      title="Pre-designed Templates"
      subtitle="Professionally laid out emails. Preview one, then use it: you get your own copy to edit, and the original stays here."
      items={items}
      noun="pre-designed templates"
    />
  )
}
