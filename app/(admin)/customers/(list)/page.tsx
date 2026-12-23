import type { Metadata } from 'next'
import AccountList, { AccountListFailed } from '@/components/customers/AccountList'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import type { OperationInput } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseAccounts } from '@/lib/customers/accounts'
import { readState } from '@/lib/ops/read'
import { readCursor } from '@/lib/ui/pagination'

export const metadata: Metadata = { title: 'Accounts' }

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const now = new Date().toISOString()
  const { status, type, cursor } = await searchParams
  // As they came: the operation refuses what the backend would not take.
  const query = { status: status || undefined, type: type || undefined, cursor: readCursor(cursor) ?? undefined, limit: 50 }
  const reading = await readState('accounts.list', { query } as OperationInput<'accounts.list'>, parseAccounts, admin)
  const invalid = reading.state === 'invalid' ? reading.message?.replace(/^status/, 'State').replace(/^type/, 'Type') : undefined
  return (
    <>
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <AccountList page={reading.data} now={now} filtered={Boolean(status || type)} deep={query.cursor !== undefined} />
        : <AccountListFailed prompt={<Unread form="page" name="Accounts" reading={reading} clearHref={status || type || cursor ? '/customers' : undefined} invalid={invalid} />} />}
    </>
  )
}
