import DataTable from '@/components/ui/DataTable'
import FactList from '@/components/ui/FactList'
import ObjectHeader from '@/components/ui/ObjectHeader'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import Skeleton from '@/components/ui/Skeleton'
import Timestamp from '@/components/ui/Timestamp'
import type { Column } from '@/components/ui/table-view'
import { planLabel, stateText, usualMetric, TYPE_NAMES, type AccountDetail, type UsagePeriod } from '@/lib/customers/accounts'
import { credits } from '@/lib/customers/usage'
import { shortId } from '@/lib/ui/palette'
import { AMOUNT, CLOSING, internalPlanEnding, LAST_AMOUNT, MetricName, PLAN_NOTE, planFacts, subscriptionFacts, TestBillingLine } from './account-facts'
import styles from './customers.module.css'

/** The backend sends the newest ones and does not say when there are more. */
const PERIOD_LIMIT = 12

/** `several`: more than the usual metric, so each line says which one, beside its plan, which takes what the others leave. */
const columns = (now: string, several = false): Column<UsagePeriod>[] => [
  { key: 'period', label: 'Period, UTC', width: several ? 168 : undefined, mono: true, rowHeader: true, phone: 'title', render: period => <span className={styles.mono}><Timestamp value={period.starts_at} format="day" now={now} /> to <Timestamp value={period.ends_at} format="day" now={now} /></span> },
  { key: 'plan', label: several ? 'Plan, metric' : 'Plan', width: several ? undefined : 128, wrap: true, phone: 'start', phoneLabel: '', render: period => <>{planLabel(period.plan_key, period.plan_source)}<span className={several ? undefined : styles.phone}>, <MetricName metric={period.metric} /></span></> },
  ...(several ? [] : [{ key: 'metric', label: 'Metric', width: 150, hideBelow: 840, phone: 'hidden', render: period => <MetricName metric={period.metric} /> } satisfies Column<UsagePeriod>]),
  { key: 'quota', label: 'Quota', width: AMOUNT, align: 'end', mono: true, phone: 'hidden', render: period => credits(period.quota_milli) },
  { key: 'reserved', label: 'Reserved', width: AMOUNT, align: 'end', mono: true, phone: 'hidden', render: period => credits(period.reserved_milli) },
  { key: 'consumed', label: 'Consumed', width: LAST_AMOUNT, align: 'end', mono: true, phone: 'start', phoneLabel: 'Consumed', render: period => <>{credits(period.consumed_milli)}<span className={styles.phone}> of {credits(period.quota_milli)}</span></> },
]

const counts = (values: Record<string, number>) => Object.entries(values).map(([name, value]) => ({ label: name[0].toUpperCase() + name.slice(1), value, mono: true }))

export default function AccountDetails({ detail, now }: { detail: AccountDetail; now: string }) {
  const { account, usage_periods: periods } = detail
  const ending = internalPlanEnding(account, now), state = stateText(account), closing = account.status === 'closing'
  return (
    <ObjectPage
      header={<ObjectHeader
        name={`Account ${shortId(account.account_id)}`}
        copy={{ text: account.account_id, subject: 'Account id' }}
        context={<>{TYPE_NAMES[account.type]}, created <Timestamp value={account.created_at} format="day" now={now} /></>}
        statuses={state === null ? [{ status: 'unknown', label: 'State not verified' }] : []}
        facts={<>{state === null || account.status === 'active' ? null : <strong className={styles.state}>{state}</strong>}<span>Opening this account was recorded.</span></>}
      />}
      notices={closing || detail.environment === 'test' || ending ? <>
        {closing ? <PromptPanel size="line" tone="empty" {...CLOSING} /> : null}
        {detail.environment === 'test' ? <TestBillingLine /> : null}
        {ending ? <PromptPanel size="line" tone="empty" title={`${ending}.`} /> : null}
      </> : null}
    >
      <div className={styles.pairs}>
        <PageSection title="Plan"><FactList items={planFacts(account, now)} /><p className={styles.notes}>{PLAN_NOTE}</p></PageSection>
        <PageSection title="Subscription"><FactList items={subscriptionFacts(account, now)} /></PageSection>
        <PageSection title="Members"><FactList items={counts(detail.members_by_status)} /><p className={styles.notes}>Current members only, by the state of each user.</p></PageSection>
        <PageSection title="Research jobs"><FactList items={counts(detail.research_jobs)} /><p className={styles.notes}>All time. Research jobs only.</p></PageSection>
      </div>
      <PageSection title="Usage" note="In credits">
        {periods.length === 0 ? <p className={styles.muted}>No usage period recorded.</p>
          : <DataTable embedded caption="Usage periods, newest first, in credits" rows={periods.map((period, index) => ({ ...period, index }))} rowKey={({ index }) => String(index)} columns={columns(now, !periods.every(({ metric }) => usualMetric(metric)))} />}
        {periods.length >= PERIOD_LIMIT ? <p className={styles.notes}>Older periods may exist.</p> : null}
      </PageSection>
    </ObjectPage>
  )
}

export function AccountLoading() {
  const lines = (title: string) => <PageSection title={title}><p><Skeleton width="medium" /></p><p><Skeleton width="long" /></p><p><Skeleton width="short" /></p></PageSection>
  return (
    <div aria-busy="true">
      <ObjectPage header={<ObjectHeader name="Account" facts={<Skeleton width="short" />} />}>
        <div className={styles.pairs}>{lines('Plan')}{lines('Subscription')}{lines('Members')}{lines('Research jobs')}</div>
        <PageSection title="Usage"><DataTable embedded state="loading" caption="Usage periods" rows={[]} rowKey={() => ''} columns={columns('')} /></PageSection>
      </ObjectPage>
    </div>
  )
}
