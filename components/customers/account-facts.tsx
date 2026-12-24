import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import type { Fact } from '@/components/ui/FactList'
import { billingText, internalPlanEnd, metricName, planText, sourceText, stateText, subscriptionText, type Account } from '@/lib/customers/accounts'
import { hasNoEnd } from '@/lib/ops/access'
import { formatTimestamp } from '@/lib/ui/format'
import styles from './customers.module.css'

export const PLAN_NOTE = 'The plan is a grant on record. It does not prove access.'
/** What "Closing" means. The backend does not send the date. */
export const CLOSING = { title: 'Deletion requested.', description: 'The person can keep the account until we begin to erase it. The date is not shown here.' }

/** The width of an amount: whole up to 9,999,999.999. The last column of a table has less space after it. */
export const AMOUNT = 134, LAST_AMOUNT = 104

// Null is a value the backend could not decide, or a word this page does not know.
const said = (text: string | null) => text === null ? <StatusBadge status="unknown" /> : text === 'None' ? <QuietFact fact="None" /> : text

export const stateCell = (account: Account) => said(stateText(account))
export const planCell = ({ plan }: Account) => said(planText(plan))
export const billingCell = (account: Account) => said(billingText(account))
export const subscriptionCell = ({ subscription }: Account) => said(subscriptionText(subscription))

export function MetricName({ metric }: { metric: string }) {
  const { text, code } = metricName(metric)
  return code ? <span className={styles.mono}>{text}</span> : text
}

export function planFacts(account: Account, now: string): Fact[] {
  const { plan } = account, selected = plan.status === 'selected'
  return [
    { label: 'Plan', value: planCell(account) },
    { label: 'Source', value: said(sourceText(plan)) },
    { label: 'Billing', value: billingCell(account) },
    ...(selected ? [
      { label: 'Valid until', value: hasNoEnd(plan.valid_until) ? 'No end date' : <Timestamp value={plan.valid_until} format="datetime" zone="utc" now={now} /> },
      { label: 'Observed', value: <Timestamp value={plan.observed_at} format="datetime" zone="utc" now={now} missing="not_recorded" /> },
    ] : []),
    ...(selected && plan.source === 'stripe' ? [
      { label: 'Billing confirmed', value: plan.billing_confirmed_at ? <Timestamp value={plan.billing_confirmed_at} format="datetime" zone="utc" now={now} /> : 'Never' },
    ] : []),
  ]
}

export function subscriptionFacts(account: Account, now: string): Fact[] {
  const { subscription } = account
  if (!subscription) return [{ label: 'State', value: <QuietFact fact="None" /> }]
  const cancels = subscription.cancel_at_period_end
  return [
    { label: 'State', value: subscriptionCell(account) },
    ...(subscriptionText(subscription) === null ? [{ label: 'Stripe state', value: subscription.status, mono: true }] : []),
    { label: 'Period ends', value: <Timestamp value={subscription.current_period_end} format="datetime" zone="utc" now={now} missing="not_recorded" /> },
    { label: 'Cancels at period end', value: cancels === null ? <MissingValue reason="not_recorded" /> : cancels ? 'Yes' : 'No' },
    { label: 'Observed', value: <Timestamp value={subscription.observed_at} format="datetime" zone="utc" now={now} /> },
    { label: 'Other subscriptions', value: subscription.other_count, mono: true },
  ]
}

/** "Internal plan ends in 26 d", or null when it does not end soon. */
export function internalPlanEnding(account: Account, now: string): string | null {
  const end = formatTimestamp(internalPlanEnd(account, now), { format: 'relative', now })
  return end.state === 'ok' ? `Internal plan ends ${end.text}` : null
}

export function TestBillingLine() {
  return <PromptPanel size="line" tone="empty" title="Billing shown here is Stripe test data." />
}
