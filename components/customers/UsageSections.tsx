import type { ReactNode } from 'react'
import DataTable from '@/components/ui/DataTable'
import FactList from '@/components/ui/FactList'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import type { Column } from '@/components/ui/table-view'
import { metricName, usualMetric } from '@/lib/customers/accounts'
import { credits, monthName, USAGE_REQUESTS, type CompanyQuota, type CompanyWork, type CustomerMonth, type CustomerUse, type InternalCap, type UsageReading } from '@/lib/customers/usage'
import { AMOUNT, LAST_AMOUNT, MetricName, RecordedPlan } from './account-facts'
import styles from './customers.module.css'

const Phone = ({ children }: { children: ReactNode }) => <span className={styles.phone}>{children}</span>
const accounts = (count: number) => <>{count}<Phone> {count === 1 ? 'account' : 'accounts'}</Phone></>
const ORIGINS = { customer: 'Customer', internal: 'Internal', platform: 'Platform' } as const

type UsageRow = { month: string; metric: string }
const month: Column<{ month: string }> = { key: 'month', label: 'Month', width: 76, rowHeader: true, phone: 'title', render: row => monthName(row.month) }
/** The plan, and the metric where there is room. With more than the usual metric each line says which one, beside its plan. */
function planColumns<Row extends UsageRow>(rows: readonly Row[], label: (row: Row) => ReactNode): Column<Row>[] {
  const several = !rows.every(row => usualMetric(row.metric))
  return [
    ...(several ? [] : [{ key: 'metric', label: 'Metric', width: 124, hideBelow: 1000, phone: 'hidden', render: row => <MetricName metric={row.metric} /> } satisfies Column<Row>]),
    { key: 'plan', label: several ? 'Plan, metric' : 'Plan', wrap: true, phone: 'badge', render: row => <>{label(row)}{several ? <>, <MetricName metric={row.metric} /></> : null}</> },
  ]
}
const recordedPlan = (row: { plan_key: string | null; plan_source: string | null }) => <RecordedPlan {...row} />
const amount = <Row,>(key: string, label: string, milli: (row: Row) => number, phone?: (row: Row) => string): Column<Row> => ({ key, label, width: AMOUNT, align: 'end', mono: true,
  ...(phone ? { phone: 'start', phoneLabel: '' } : { phone: 'hidden' }), render: row => phone ? <><span className={styles.wide}>{credits(milli(row))}</span><span className={styles.phone}>{phone(row)}</span></> : credits(milli(row)) })

const customerColumns = (rows: readonly CustomerUse[]): Column<CustomerUse>[] => [
  month, ...planColumns(rows, row => row.group === 'other' ? 'Other' : recordedPlan(row)),
  { key: 'accounts', label: 'Accounts', width: 100, align: 'end', mono: true, phone: 'hidden', render: row => row.account_count },
  amount('consumed', 'Consumed', row => row.consumed_milli, row => `${row.account_count} ${row.account_count === 1 ? 'account' : 'accounts'}, consumed ${credits(row.consumed_milli)}`),
]
const workColumns = (rows: readonly CompanyWork[]): Column<CompanyWork>[] => [
  month, ...planColumns(rows, recordedPlan),
  { key: 'origin', label: 'Origin', width: 80, phone: 'start', phoneLabel: '', render: row => ORIGINS[row.origin] },
  { key: 'accounts', label: 'Accounts', width: 92, align: 'end', mono: true, hideBelow: 840, phone: 'end', render: row => accounts(row.account_count) },
  { key: 'jobs', label: 'Jobs', width: 80, align: 'end', mono: true, hideBelow: 840, phone: 'hidden', render: row => row.job_count },
  amount('reserved', 'Reserved', row => row.reserved_milli),
  amount('consumed', 'Consumed', row => row.consumed_milli, row => `Consumed ${credits(row.consumed_milli)}, reserved ${credits(row.reserved_milli)}, returned ${credits(row.returned_milli)}`),
  { ...amount<CompanyWork>('returned', 'Returned', row => row.returned_milli), width: LAST_AMOUNT },
]
const quotaColumns = (rows: readonly CompanyQuota[]): Column<CompanyQuota>[] => [
  month, ...planColumns(rows, recordedPlan),
  { key: 'accounts', label: 'Accounts', width: 92, align: 'end', mono: true, hideBelow: 720, phone: 'start', phoneLabel: '', render: row => accounts(row.account_count) },
  { ...amount<CompanyQuota>('quota', 'Quota', row => row.quota_milli), phone: 'end', phoneLabel: 'Quota' },
  amount('reserved', 'Reserved', row => row.reserved_milli),
  amount('consumed', 'Consumed', row => row.consumed_milli, row => `Consumed ${credits(row.consumed_milli)}, reserved ${credits(row.reserved_milli)}`),
]

type CapRow = { month: string; cap: InternalCap | undefined }
const cap = (key: string, label: string, milli: (cap: InternalCap) => number, phone: 'badge' | 'start' | 'end'): Column<CapRow> => ({ key, label, align: 'end', mono: true, phone, phoneLabel: label,
  render: row => row.cap ? credits(milli(row.cap)) : <MissingValue reason="not_recorded" label="Not configured" /> })
const CAP_COLUMNS: Column<CapRow>[] = [
  month, cap('team', 'Team', row => row.team_milli, 'badge'), cap('per_admin', 'Per admin', row => row.per_admin_milli, 'start'), cap('committed', 'Committed', row => row.committed_milli, 'end'),
]

type AdminRow = { month: string; key: string; value: ReactNode }
const ADMIN_COLUMNS: Column<AdminRow>[] = [month, { key: 'admin', label: 'Committed by admin', render: row => row.value }]

function adminRows({ month, per_admin_milli: most, by_admin: admins, by_admin_omitted: omitted }: InternalCap): AdminRow[] {
  const line = (key: string, value: ReactNode): AdminRow => ({ month, key: `${month} ${key}`, value })
  return [
    ...admins.map(({ user_id: id, committed_milli: milli }) => line(id, <><span className={styles.mono} title={id}>{id.slice(0, 8)}</span>, <span className={styles.mono}>{credits(milli)}</span> of <span className={styles.mono}>{credits(most)}</span></>)),
    ...(omitted > 0 ? [line('more', `and ${omitted} more, not shown`)] : []),
    ...(admins.length === 0 && omitted === 0 ? [line('none', <QuietFact fact="None" />)] : []),
  ]
}

const rowKey = (row: UsageRow & { plan_key: string | null; plan_source: string | null; group?: string; origin?: string }) => JSON.stringify([row.month, row.metric, row.group ?? row.origin, row.plan_key, row.plan_source])

/** Why the admins of some month are not all in the table under it. */
function AdminsLeftOut({ rest }: { rest: NonNullable<UsageReading['rest']> }) {
  const note = 'An admin who is not shown may have a larger amount.'
  return rest.state === 'too_many' ? <PromptPanel size="line" tone="warning" title={`The list by admin stops after ${USAGE_REQUESTS} requests.`} description={note} />
    : <Unread form="line" name="The other admins" reading={rest} rest={note} />
}

/** The four parts of the usage. `asked`: the months of the request, newest first. */
export default function UsageSections({ usage, rest, asked, now }: UsageReading & { asked: readonly string[]; now: string }) {
  const { grouped, caps } = usage
  const mixed = usage.environment_separated ? null : ' Test and live usage are not separated.'
  const capRows = asked.map(month => ({ month, cap: caps.find(cap => cap.month === month) }))
  const configured = capRows.flatMap(({ cap }) => cap ? [cap] : [])
  return <>
    <PageSection title="Customers">
      {grouped ? <>
        <Customers rows={grouped.customers} months={grouped.months} threshold={grouped.threshold} />
        <p className={styles.notes}>
          Use of the quota periods that end in the month, not of its calendar days. {grouped.months.some(({ late_consumed_milli: late }) => late !== undefined)
            ? <>Work settled after the month ends is in no plan above{grouped.lateUntil ? <>, and is counted up to <Timestamp value={grouped.lateUntil} format="day" now={now} withYear /></> : null}.</>
            : 'Work settled after the month ends is not included.'}
          {' '}Plans under {grouped.threshold} accounts are added up in Other, which can also include a larger plan.{mixed}
        </p>
      </> : <NotServed />}
    </PageSection>
    <PageSection title="Company work">
      {grouped ? <>
        {grouped.work.length ? <DataTable embedded caption="Company work by month, in credits. Accounts and jobs are the ones with a movement." rows={grouped.work} rowKey={rowKey} columns={workColumns(grouped.work)} />
          : <p className={styles.muted}>No company work recorded in these months.</p>}
        <p className={styles.notes}>Entries written in the month.{mixed}</p>
      </> : <NotServed />}
    </PageSection>
    <PageSection title="Company quotas">
      {grouped ? <>
        {grouped.quotas.length ? <DataTable embedded caption="Company quotas by month, in credits" rows={grouped.quotas} rowKey={rowKey} columns={quotaColumns(grouped.quotas)} />
          : <p className={styles.muted}>No company quota period starts in these months.</p>}
        <p className={styles.notes}>Current balance of the periods that start in the month.{mixed}</p>
      </> : <NotServed />}
    </PageSection>
    <PageSection title="Internal caps">
      <DataTable embedded caption="Internal caps by month, in credits" rows={capRows} rowKey={row => row.month} columns={CAP_COLUMNS} />
      {rest ? <div className={styles.gap}><AdminsLeftOut rest={rest} /></div> : null}
      {configured.length ? <div className={styles.gap}><DataTable embedded caption="Committed by each admin, by month, in credits" rows={configured.flatMap(adminRows)} rowKey={row => row.key} columns={ADMIN_COLUMNS} /></div> : null}
      <p className={styles.notes}>Committed is reserved minus returned. It is not consumption. Only this backend&apos;s billing environment.</p>
    </PageSection>
  </>
}

const loading = <Row,>(caption: string, columns: readonly Column<Row>[]) => <DataTable embedded state="loading" caption={caption} rows={[]} rowKey={() => ''} columns={columns} />

/** The four parts with the columns they will have. */
export function UsageLoading() {
  return <>
    <PageSection title="Customers">{loading('Customers', customerColumns([]))}</PageSection>
    <PageSection title="Company work">{loading('Company work', workColumns([]))}</PageSection>
    <PageSection title="Company quotas">{loading('Company quotas', quotaColumns([]))}</PageSection>
    <PageSection title="Internal caps">{loading('Internal caps', CAP_COLUMNS)}</PageSection>
  </>
}

function NotServed() {
  return <PromptPanel size="line" tone="empty" title="Not on this backend yet" />
}

function Customers({ rows, months, threshold }: { rows: readonly CustomerUse[]; months: readonly CustomerMonth[]; threshold: number }) {
  const withheld = months.filter(({ status }) => status !== 'available'), late = months.filter(({ status, late_consumed_milli: late }) => status === 'available' && late !== undefined)
  const several = new Set(months.map(({ metric }) => metric)).size > 1
  const label = (month: string, metric: string) => several ? `${monthName(month)}, ${metricName(metric).text}` : monthName(month)
  const order = months.map(({ month, metric }) => label(month, metric))
  return <>
    {rows.length ? <DataTable embedded caption="Customer use by month, in credits. Accounts are the ones with a quota period that ends in the month." rows={rows} rowKey={rowKey} columns={customerColumns(rows)} /> : null}
    {late.length || withheld.length ? <div className={rows.length ? styles.gap : undefined}><FactList labelWidth={96} items={[...late.map(({ month, metric, late_consumed_milli: milli }) => ({
      label: label(month, metric), value: <>Settled later: {milli === null || milli === undefined ? <MissingValue reason="not_known" label="Not counted yet" /> : <span className={styles.mono}>{credits(milli)}</span>}</>,
    })), ...withheld.map(({ month, metric, status }) => ({
      label: label(month, metric),
      value: status === 'not_closed' ? 'Not closed yet. Customer use is shown after the month ends.' : `Fewer than ${threshold} customer accounts. Not shown.`,
    }))].sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))} /></div> : null}
  </>
}
