'use client'

import { useParams, usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { CampaignWizard } from '@/components/campaign/CampaignWizard'

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>()
  const pathname = usePathname()

  // After the first auto-save the address changes from /campaigns/new to /campaigns/<id>
  // (history.replaceState). The route param stays "new" for that silent change, so keying
  // on it keeps the wizard mounted and the user's typing untouched. A real navigation to
  // another campaign changes the param and remounts the wizard.
  //
  // The one case the param cannot tell apart: the user opens "Create campaign" while a
  // saved draft is on screen. The param is still "new", but the address went back to
  // /campaigns/new, so we start a fresh session.
  const [session, setSession] = useState(0)
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current !== pathname && pathname === '/campaigns/new') setSession((s) => s + 1)
    lastPath.current = pathname
  }, [pathname])

  return <CampaignWizard key={`${id}:${session}`} campaignId={id} />
}
