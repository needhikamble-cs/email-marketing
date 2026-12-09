'use client'

import { useParams } from 'next/navigation'

import { CampaignWizard } from '@/components/campaign/CampaignWizard'

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>()
  // Stable key: after the first auto-save the address changes from /new to the
  // real id, and the wizard must keep its state rather than reload.
  return <CampaignWizard key="wizard" campaignId={id} />
}
