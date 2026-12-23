import type { Metadata } from 'next'
import AccountDetails from '@/components/customers/AccountDetails'
import MessageScreen from '@/components/shell/MessageScreen'
import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import Unread from '@/components/ui/Unread'
import { uuid } from '@/lib/admin-api/input'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseAccountDetail } from '@/lib/customers/accounts'
import { readState } from '@/lib/ops/read'

// Fixed: a title made from the account would read it a second time, and each reading is recorded.
export const metadata: Metadata = { title: 'Account' }

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminUser()
  const now = new Date().toISOString()
  const id = accountId((await params).id)
  if (id === null) return <NotFound />
  const reading = await readState('accounts.detail', { params: { account_id: id } }, parseAccountDetail, admin)
  if (reading.state === 'ok') return <AccountDetails detail={reading.data} now={now} />
  if (reading.state === 'not_found') return <NotFound recorded />
  // Each reading is recorded, so only a click repeats it.
  return (
    <MessageScreen>
      <Unread form="page" name="Account" reading={reading} unavailable="We don't know if this visit was recorded." headingLevel={1} />
    </MessageScreen>
  )
}

function accountId(value: string): string | null {
  try { return uuid.parse(decodeURIComponent(value)) } catch { return null }
}

function NotFound({ recorded = false }: { recorded?: boolean }) {
  return (
    <MessageScreen>
      <PromptPanel tone="empty" label="Not found" title="Account not found" headingLevel={1} description={`No account has this identifier.${recorded ? ' Opening this account was recorded.' : ''}`}
        action={<LinkButton href="/customers">See accounts</LinkButton>} />
    </MessageScreen>
  )
}
