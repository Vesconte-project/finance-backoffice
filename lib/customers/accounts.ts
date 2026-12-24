import { code, count, flag, instant, list, nullable, oneOf, row, text, type Reader } from '../answers/shape'
import { uuid } from '../admin-api/input'

// GET /v1/admin/accounts and /v1/admin/accounts/{account_id}, and the words the pages use
// for them. A plan on record is not access, so none of these words says that an account
// works, and "none" is never the free plan.

export type AccountPlan = {
  status: 'selected' | 'none' | 'ambiguous' | 'not_configured'
  key: 'free' | 'pro' | 'premium' | 'internal' | null; source: 'stripe' | 'admin' | null
  valid_until: string | null; observed_at: string | null
  billing_health: 'current' | 'degraded' | 'expired' | 'not_confirmed' | 'unavailable' | null; billing_confirmed_at: string | null
}
// `status` is the word of Stripe, which can add some.
export type AccountSubscription = { status: string; current_period_end: string | null; cancel_at_period_end: boolean | null; observed_at: string; other_count: number }
// `status` is a word of the backend, which can add some.
export type Account = {
  account_id: string; type: 'personal' | 'organization'; status: string; created_at: string; member_count: number
  plan: AccountPlan; subscription: AccountSubscription | null
}
export type AccountPage = { environment: 'test' | 'live'; items: Account[]; next_cursor: string | null }
export type UsagePeriod = { metric: string; starts_at: string; ends_at: string; plan_key: string | null; plan_source: string | null; quota_milli: number; reserved_milli: number; consumed_milli: number }
export type AccountDetail = {
  environment: 'test' | 'live'; account: Account
  members_by_status: { active: number; suspended: number; deleted: number }
  research_jobs: { queued: number; running: number; completed: number; failed: number; canceled: number }
  usage_periods: UsagePeriod[]
}

const environment = oneOf('test', 'live')

const readPlan: Reader<AccountPlan> = value => {
  const plan = row(value)
  const status = oneOf('selected', 'none', 'ambiguous', 'not_configured')(plan.status)
  const key = oneOf('free', 'pro', 'premium', 'internal'), source = oneOf('stripe', 'admin')
  // A selected plan names itself.
  const named = status === 'selected' ? <T>(read: Reader<T>): Reader<T | null> => read : nullable
  return { status, key: named(key)(plan.key), source: named(source)(plan.source), valid_until: nullable(instant)(plan.valid_until), observed_at: nullable(instant)(plan.observed_at),
    billing_health: nullable(oneOf('current', 'degraded', 'expired', 'not_confirmed', 'unavailable'))(plan.billing_health), billing_confirmed_at: nullable(instant)(plan.billing_confirmed_at) }
}

const readSubscription: Reader<AccountSubscription> = value => {
  const subscription = row(value)
  return { status: code(subscription.status), current_period_end: nullable(instant)(subscription.current_period_end), cancel_at_period_end: nullable(flag)(subscription.cancel_at_period_end),
    observed_at: instant(subscription.observed_at), other_count: count(subscription.other_count) }
}

const readAccount: Reader<Account> = value => {
  const account = row(value)
  return { account_id: uuid.parse(text(account.account_id)), type: oneOf('personal', 'organization')(account.type), status: code(account.status),
    created_at: instant(account.created_at), member_count: count(account.member_count), plan: readPlan(account.plan), subscription: nullable(readSubscription)(account.subscription) }
}

export function parseAccounts(payload: unknown): AccountPage {
  const page = row(payload)
  return { environment: environment(page.environment), items: list(readAccount)(page.items), next_cursor: nullable(text)(page.next_cursor) }
}

const readPeriod: Reader<UsagePeriod> = value => {
  const period = row(value)
  return { metric: code(period.metric), starts_at: instant(period.starts_at), ends_at: instant(period.ends_at), plan_key: nullable(code)(period.plan_key), plan_source: nullable(code)(period.plan_source),
    quota_milli: count(period.quota_milli), reserved_milli: count(period.reserved_milli), consumed_milli: count(period.consumed_milli) }
}

export function parseAccountDetail(payload: unknown): AccountDetail {
  const answer = row(payload), members = row(answer.members_by_status), jobs = row(answer.research_jobs)
  oneOf('milli_credit')(answer.usage_unit)
  return {
    environment: environment(answer.environment), account: readAccount(answer.account),
    members_by_status: { active: count(members.active), suspended: count(members.suspended), deleted: count(members.deleted) },
    research_jobs: { queued: count(jobs.queued), running: count(jobs.running), completed: count(jobs.completed), failed: count(jobs.failed), canceled: count(jobs.canceled) },
    usage_periods: list(readPeriod)(answer.usage_periods),
  }
}

export const TYPE_NAMES = { personal: 'Personal', organization: 'Organization' } as const
export const STATES = new Map([['active', 'Active'], ['closing', 'Closing'], ['suspended', 'Suspended'], ['closed', 'Closed']])
const PLANS = new Map([['free', 'Free'], ['pro', 'Pro'], ['premium', 'Premium'], ['internal', 'Internal']])
const SOURCES = new Map([['stripe', 'Stripe'], ['admin', 'Admin']])
const HEALTH = { current: 'Recently confirmed', degraded: 'Confirmation is old', expired: 'Confirmation expired', not_confirmed: 'Never confirmed', unavailable: null } as const
const SUBSCRIPTIONS = new Map([['active', 'Active'], ['trialing', 'Trial'], ['past_due', 'Payment overdue'], ['unpaid', 'Unpaid'], ['canceled', 'Canceled'], ['incomplete', 'Incomplete'],
  ['incomplete_expired', 'Incomplete, expired'], ['paused', 'Paused']])

// Null means not verified, here and below.
export const stateText = ({ status }: Account): string | null => STATES.get(status) ?? null
export const planText = ({ status, key }: AccountPlan): string | null => status === 'none' ? 'No plan set' : status === 'selected' ? PLANS.get(key ?? '') ?? null : null
export const sourceText = ({ status, source }: AccountPlan): string | null => status === 'none' ? 'None' : status === 'selected' ? SOURCES.get(source ?? '') ?? null : null
export function billingText({ plan, subscription }: Account): string | null {
  if (plan.status === 'none') return subscription ? 'See subscription' : 'None'
  if (plan.status !== 'selected') return null
  if (plan.source === 'admin') return 'Set by an admin'
  return plan.billing_health && HEALTH[plan.billing_health]
}
export const subscriptionText = (subscription: AccountSubscription | null): string | null => subscription ? SUBSCRIPTIONS.get(subscription.status) ?? null : 'None'

// Of a usage row, where both are open words. A word that is not here goes as it came.
export const planLabel = (key: string | null, source: string | null): string =>
  key === null ? 'No plan recorded' : [PLANS.get(key) ?? key, source === null ? null : SOURCES.get(source) ?? source].filter(Boolean).join(', ')
export const metricName = (metric: string): { text: string; code: boolean } => metric === 'research_units' ? { text: 'Research credits', code: false } : { text: metric, code: true }
/** Research credits. A page that only has this one does not need to name it on every line. */
export const usualMetric = (metric: string): boolean => !metricName(metric).code

const SOON = 30 * 86_400_000
export function internalPlanEnd({ plan }: Account, now: string): string | null {
  const left = plan.status === 'selected' && plan.key === 'internal' && plan.valid_until ? Date.parse(plan.valid_until) - Date.parse(now) : NaN
  return left > 0 && left < SOON ? plan.valid_until : null
}
