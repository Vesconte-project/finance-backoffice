import type { Metadata } from 'next'
import UsageFilters from '@/components/customers/UsageFilters'
import UsageSections from '@/components/customers/UsageSections'
import MessageScreen from '@/components/shell/MessageScreen'
import ObjectPage from '@/components/ui/ObjectPage'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import type { OperationInput } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import { FIRST_MONTH, lastClosedMonth, monthsUpTo, parseMonthlyUsage, type MonthlyUsage } from '@/lib/customers/usage'
import { readState, type ReadState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Usage' }

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const now = new Date()
  const asked = await searchParams
  const to = asked.to || lastClosedMonth(now), months = asked.months || '3'
  // The operation refuses what the backend would not take, so the months below are only made from what it accepted.
  const requested = () => monthsUpTo(String(to).trim(), Number(months))
  const early = /^\d{4}-\d{2}$/.test(String(to)) && /^\d{1,2}$/.test(String(months)) && Number(months) > 0 && requested().at(-1)! < FIRST_MONTH
  const reading: ReadState<MonthlyUsage> = early ? { state: 'invalid', status: 400, message: 'The first month is before Jan 2000.' } : await readState('usage.monthly', { query: { to_month: to, months } } as OperationInput<'usage.monthly'>, payload => parseMonthlyUsage(payload, requested()), admin)
  const invalid = reading.state === 'invalid'
  return (
    <ObjectPage header={<UsageFilters
      to={invalid ? '' : String(to)} months={invalid ? '3' : String(months)} latest={now.toISOString().slice(0, 7)}
      note={reading.state === 'ok' ? `Credits, not money.${reading.data.provisional ? ' Provisional pricing.' : ''}` : ''}
    />}>
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <UsageSections usage={reading.data} asked={requested()} now={now.toISOString()} />
        : <MessageScreen><Unread form="page" name="Usage" reading={reading} clearHref={asked.to || asked.months ? '/customers/usage' : undefined} invalid={invalid ? reading.message?.replace(/^to_month/, 'Final month') : undefined} /></MessageScreen>}
    </ObjectPage>
  )
}
