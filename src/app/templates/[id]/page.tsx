'use client'

import { useParams, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

import { TemplateEditor } from '@/components/templates/TemplateEditor'

function Editor() {
  const { id } = useParams<{ id: string }>()
  const mode = useSearchParams().get('mode')
  // key forces a clean editor when moving from "new" to the saved id.
  return <TemplateEditor key={id} templateId={id} initialMode={mode === 'html' ? 'html' : undefined} />
}

export default function EditTemplatePage() {
  return (
    <Suspense fallback={null}>
      <Editor />
    </Suspense>
  )
}
