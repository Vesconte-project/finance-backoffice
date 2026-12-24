import type { ReactNode } from 'react'
import FactList from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import Pagination from '@/components/ui/Pagination'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import Timestamp from '@/components/ui/Timestamp'
import type { Column } from '@/components/ui/table-view'
import { stateText, STATES, TYPE_NAMES, type Account, type AccountPage } from '@/lib/customers/accounts'
import type { FilterSpec } from '@/lib/ui/filters'
import { shortId } from '@/lib/ui/palette'
import { billingCell, CLOSING, internalPlanEnding, PLAN_NOTE, planCell, planFacts, stateCell, subscriptionCell, subscriptionFacts, TestBillingLine } from './account-facts'
import styles from './customers.module.css'

const options = (names: Record<string, string>) => [{ value: '', label: 'Any' }, ...Object.entries(names).map(([value, label]) => ({ value, label }))]
const FILTERS: FilterSpec = { selects: [{ param: 'status', label: 'State', options: options(Object.fromEntries(STATES)) }, { param: 'type', label: 'Type', options: options(TYPE_NAMES) }] }

const columns = (now: string): Column<Account>[] => [
  { key: 'account', label: 'Account', width: 128, mono: true, rowHeader: true, phone: 'title', render: ({ account_id: id }) => <span title={id}>{shortId(id)}</span> },
  { key: 'type', label: 'Type', width: 104, hideBelow: 840, phone: 'hidden', render: ({ type }) => TYPE_NAMES[type] },
  { key: 'state', label: 'State', width: 116, phone: 'badge', render: stateCell },
  { key: 'plan', label: 'Plan', width: 116, phone: 'start', phoneLabel: '', render: planCell },
  { key: 'billing', label: 'Billing', phone: 'end', render: billingCell },
  { key: 'subscription', label: 'Subscription', width: 144, phone: 'hidden', render: subscriptionCell },
  { key: 'members', label: 'Members', width: 96, align: 'end', mono: true, phone: 'hidden', render: account => account.member_count },
  // On a phone it is the last line, with the type and the members.
  { key: 'created', label: 'Created', width: 100, hideBelow: 1000, phone: 'start', phoneLabel: '', render: account => <>
    <span className={styles.phone}>{TYPE_NAMES[account.type]}, {account.member_count} {account.member_count === 1 ? 'member' : 'members'}, created </span><Timestamp value={account.created_at} format="day" now={now} />
  </> },
]

const list = { caption: 'Accounts, newest first', mode: 'server', filters: FILTERS, rowKey: ({ account_id: id }: Account) => id } as const

export function AccountListLoading() {
  return <ListPage {...list} state="loading" rows={[]} columns={columns('')} empty={null} />
}

type AccountListProps = {
  page: AccountPage
  now: string
  /** A state or a type was asked for. */
  filtered: boolean
  /** Not the first page. */
  deep: boolean
}

export default function AccountList({ page, now, filtered, deep }: AccountListProps) {
  const { items, next_cursor: nextCursor } = page
  // The words of this list, in the place of the general ones.
  const noMatch = filtered && !deep && items.length === 0
    ? <PromptPanel tone="empty" label="No match" title="No account matches" description="No account has this state and type." action={<LinkButton href="/customers">Clear filters</LinkButton>} /> : undefined
  return (
    <ListPage
      {...list} rows={items} columns={columns(now)} rowHref={account => accountHref(account)} panel={account => <Detail account={account} now={now} />}
      notices={notices(page, now)} failed={noMatch}
      empty={<PromptPanel tone="empty" label="Empty" title="No accounts" description="The backend returned no account." />}
      footer={<Pagination mode="cursor" nextCursor={nextCursor} note={PLAN_NOTE} />}
    />
  )
}

export function AccountListFailed({ prompt }: { prompt: ReactNode }) {
  return <ListPage {...list} rows={[]} columns={columns('')} empty={null} failed={prompt} />
}

const accountHref = ({ account_id: id }: Account) => `/customers/${id}`

function notices({ environment, items }: AccountPage, now: string): ReactNode {
  const ending = items.flatMap(account => { const text = internalPlanEnding(account, now); return text ? [{ account, text }] : [] })
  if (environment !== 'test' && ending.length === 0) return null
  return <>
    {environment === 'test' ? <TestBillingLine /> : null}
    {ending.length > 3 ? <PromptPanel size="line" tone="empty" title={`${ending.length} internal plans on this page end in under 30 days.`} />
      : ending.map(({ account, text }) => <PromptPanel key={account.account_id} size="line" tone="empty" title={`${text}.`} description={<>Account <span className={styles.mono}>{shortId(account.account_id)}</span></>} />)}
  </>
}

function Detail({ account, now }: { account: Account; now: string }) {
  const id = account.account_id, ending = internalPlanEnding(account, now)
  return (
    <SidePanel title={`Account ${shortId(id)}`} meta={ending}
      next={{ text: 'Opening an account is recorded.', action: <LinkButton variant="primary" href={accountHref(account)}>Open account</LinkButton> }}>
      <PanelSection title="Account">
        <FactList items={[
          { label: 'Identifier', value: id, copy: id, mono: true }, { label: 'Type', value: TYPE_NAMES[account.type] }, { label: 'State', value: stateCell(account) },
          ...(stateText(account) === null ? [{ label: 'State served', value: account.status, mono: true }] : []),
          { label: 'Created', value: <Timestamp value={account.created_at} format="datetime" zone="utc" now={now} /> }, { label: 'Members', value: account.member_count, mono: true },
        ]} />
        {account.status === 'closing' ? <p className={styles.notes}>{CLOSING.title} {CLOSING.description}</p> : null}
      </PanelSection>
      <PanelSection title="Plan"><FactList items={planFacts(account, now)} /></PanelSection>
      <PanelSection title="Subscription"><FactList items={subscriptionFacts(account, now)} /></PanelSection>
    </SidePanel>
  )
}
