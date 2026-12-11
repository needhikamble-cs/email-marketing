'use client'

import { useCallback, useEffect, useState } from 'react'

import type { TemplateCategoryInfo } from '@/lib/templateCategories'

/** The managed category list (names and how many templates use each). */
export function useTemplateCategories() {
  const [categories, setCategories] = useState<TemplateCategoryInfo[]>([])
  const [loaded, setLoaded] = useState(false)
  const reload = useCallback(async () => {
    try {
      const res = await fetch('/api/template-categories')
      const data = await res.json()
      if (res.ok) setCategories(data.categories ?? [])
    } finally {
      setLoaded(true)
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  return { categories, loaded, reload }
}
