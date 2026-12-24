import type { Metadata } from 'next'
import UsageFilters from '@/components/customers/UsageFilters'
import UsageSections from '@/components/customers/UsageSections'
import MessageScreen from '@/components/shell/MessageScreen'
import ObjectPage from '@/components/ui/ObjectPage'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { FIRST_MONTH, lastClosedMonth, monthsUpTo, readMonthlyUsage, type UsageReading } from '@/lib/customers/usage'
import type { ReadState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Usage' }

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const now = new Date()
  const asked = await searchParams
  const to = asked.to || lastClosedMonth(now), months = asked.months || '3'
  // The operation refuses what the backend would not take, so the months below are only made from what it accepted.
  const requested = () => monthsUpTo(String(to).trim(), Number(months))
  const early = /^\d{4}-\d{2}$/.test(String(to)) && /^\d{1,2}$/.test(String(months)) && Number(months) > 0 && requested().at(-1)! < FIRST_MONTH
  const reading: ReadState<UsageReading> = early ? { state: 'invalid', status: 400, message: 'The first month is before Jan 2000.' } : await readMonthlyUsage({ to_month: to, months }, requested, admin)
  // The list by admin has more pages, and one of them can be the one that has to wait.
  const rest = reading.state === 'ok' ? reading.data.rest : null
  const invalid = reading.state === 'invalid'
  return (
    <ObjectPage header={<UsageFilters
      to={invalid ? '' : String(to)} months={invalid ? '3' : String(months)} latest={now.toISOString().slice(0, 7)}
      note={reading.state === 'ok' ? `Credits, not money.${reading.data.usage.provisional ? ' Provisional pricing.' : ''}` : ''}
    />}>
      <WaitAndRead readings={rest && rest.state !== 'too_many' ? [reading, rest] : [reading]} />
      {reading.state === 'ok' ? <UsageSections {...reading.data} asked={requested()} now={now.toISOString()} />
        : <MessageScreen><Unread form="page" name="Usage" reading={reading} clearHref={asked.to || asked.months ? '/customers/usage' : undefined} invalid={invalid ? reading.message?.replace(/^to_month/, 'Final month') : undefined} /></MessageScreen>}
    </ObjectPage>
  )
}
