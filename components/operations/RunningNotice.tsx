'use client'

import type { ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import PromptPanel from '@/components/ui/PromptPanel'

/** Without a running run in the list, one can still be going. `flows`: the ones that have a run running. The filters change only the address. */
export default function RunningNotice({ flows, latest, action }: { flows: readonly (string | null)[]; latest: number; action?: ReactNode }) {
  const filters = useSearchParams(), flow = filters.get('flow')
  if (filters.get('state') !== 'running' || (flow ? flows.includes(flow) : flows.length)) return null
  return <PromptPanel size="line" tone="warning" title={`No running run${flow ? ' of this flow' : ''} in the latest ${latest}.`} description="An older run may still be going." action={action} />
}
