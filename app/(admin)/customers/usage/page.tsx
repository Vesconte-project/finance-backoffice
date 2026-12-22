import type { Metadata } from 'next'
import ReadPrompt from '@/components/customers/ReadPrompt'
import UsageFilters from '@/components/customers/UsageFilters'
import UsageSections from '@/components/customers/UsageSections'
import MessageScreen from '@/components/shell/MessageScreen'
import ObjectPage from '@/components/ui/ObjectPage'
import type { OperationInput } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import { lastClosedMonth, monthsUpTo, parseMonthlyUsage } from '@/lib/customers/usage'
import { readState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Usage' }

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const now = new Date()
  const asked = await searchParams
  const to = asked.to || lastClosedMonth(now), months = asked.months || '3'
  // The operation refuses what the backend would not take, so the months below are only made from what it accepted.
  const requested = () => monthsUpTo(String(to).trim(), Number(months))
  const reading = await readState('usage.monthly', { query: { to_month: to, months } } as OperationInput<'usage.monthly'>, payload => parseMonthlyUsage(payload, requested()), admin)
  const invalid = reading.state === 'invalid'
  return (
    <ObjectPage header={<UsageFilters
      to={invalid ? '' : String(to)} months={invalid ? '3' : String(months)} latest={now.toISOString().slice(0, 7)}
      note={reading.state === 'ok' ? `Credits, not money.${reading.data.provisional ? ' Provisional pricing.' : ''}` : ''}
    />}>
      {reading.state === 'ok' ? <UsageSections usage={reading.data} asked={requested()} />
        : <MessageScreen><ReadPrompt failure={reading} name="Usage" now={now.toISOString()} clearHref="/customers/usage" invalid={invalid ? reading.message?.replace(/^to_month/, 'Final month') : undefined} /></MessageScreen>}
    </ObjectPage>
  )
}
