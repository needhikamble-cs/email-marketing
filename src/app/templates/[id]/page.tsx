'use client'

import { useParams } from 'next/navigation'

import { TemplateEditor } from '@/components/templates/TemplateEditor'

export default function EditTemplatePage() {
  const { id } = useParams<{ id: string }>()
  // key forces a clean editor when moving from "new" to the saved id.
  return <TemplateEditor key={id} templateId={id} />
}
