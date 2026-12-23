import { code, count, flag, instant, list, MalformedAnswer, nullable, oneOf, optional, row, text, type Reader } from '../answers/shape'
import { month as monthRule, uuid } from '../admin-api/input'

// GET /v1/admin/usage/monthly. The backend groups the customers, so that a small group is
// never shown; nothing here adds up, splits or compares.

export type CustomerUse = { month: string; metric: string; group: 'named' | 'other'; plan_key: string | null; plan_source: string | null; account_count: number; consumed_milli: number }
export type CustomerMonth = { month: string; metric: string; status: 'available' | 'not_closed' | 'too_few_accounts'
  /** Settled after the month, so in none of its rows. Null: not counted yet. Undefined on a backend that does not send it. */
  late_consumed_milli?: number | null }
export type CompanyWork = { month: string; metric: string; plan_key: string | null; plan_source: string | null; origin: 'customer' | 'internal' | 'platform'
  account_count: number; reserved_milli: number; consumed_milli: number; returned_milli: number; job_count: number }
export type CompanyQuota = { month: string; metric: string; plan_key: string | null; plan_source: string | null; account_count: number; quota_milli: number; reserved_milli: number; consumed_milli: number }
export type InternalCap = { month: string; team_milli: number; per_admin_milli: number; committed_milli: number
  // Undefined on a backend that does not send them yet.
  by_admin?: { user_id: string; committed_milli: number }[]; by_admin_omitted?: number }
export type MonthlyUsage = {
  provisional: boolean; environment_separated: boolean
  // Null on a backend that does not group the customers: its movements and quotas hold rows
  // of customers, so none of them goes on.
  grouped: { threshold: number; customers: CustomerUse[]; months: CustomerMonth[]; work: CompanyWork[]; quotas: CompanyQuota[]
    /** The late work is counted up to here. Undefined on a backend that does not send it. */
    lateUntil?: string } | null
  caps: InternalCap[]
}

const readMonth: Reader<string> = value => monthRule.parse(text(value))
const rowOf = (value: unknown) => {
  const item = row(value)
  return { item, common: { month: readMonth(item.month), metric: code(item.metric) } }
}
const planOf = (item: Record<string, unknown>) => ({ plan_key: nullable(code)(item.plan_key), plan_source: nullable(code)(item.plan_source) })

const readCustomer: Reader<CustomerUse> = value => {
  const { item, common } = rowOf(value)
  return { ...common, ...planOf(item), group: oneOf('named', 'other')(item.group), account_count: count(item.account_count), consumed_milli: count(item.consumed_milli) }
}
const readCustomerMonth: Reader<CustomerMonth> = value => {
  const { item, common } = rowOf(value)
  return { ...common, status: oneOf('available', 'not_closed', 'too_few_accounts')(item.status), late_consumed_milli: optional(nullable(count))(item.late_consumed_milli) }
}
const readWork: Reader<CompanyWork> = value => {
  const { item, common } = rowOf(value)
  return { ...common, ...planOf(item), origin: oneOf('customer', 'internal', 'platform')(item.origin), account_count: count(item.account_count), reserved_milli: count(item.reserved_milli),
    consumed_milli: count(item.consumed_milli), returned_milli: count(item.returned_milli), job_count: count(item.job_count) }
}
const readQuota: Reader<CompanyQuota> = value => {
  const { item, common } = rowOf(value)
  return { ...common, ...planOf(item), account_count: count(item.account_count), quota_milli: count(item.quota_milli), reserved_milli: count(item.reserved_milli), consumed_milli: count(item.consumed_milli) }
}
const readCap: Reader<InternalCap> = value => {
  const cap = row(value)
  return { month: readMonth(cap.month), team_milli: count(cap.team_milli), per_admin_milli: count(cap.per_admin_milli), committed_milli: count(cap.committed_milli),
    by_admin: optional(list(entry => { const admin = row(entry); return { user_id: uuid.parse(text(admin.user_id)), committed_milli: count(admin.committed_milli) } }))(cap.by_admin),
    by_admin_omitted: optional(count)(cap.by_admin_omitted) }
}

const newestFirst = <T extends { month: string }>(rows: T[]): T[] => rows.toSorted((a, b) => b.month.localeCompare(a.month))

/** `asked`: the months of the request. Each one has to say what happened to its customer use. */
export function parseMonthlyUsage(payload: unknown, asked: readonly string[]): MonthlyUsage {
  const answer = row(payload)
  oneOf('milli_credit')(answer.unit)
  const threshold = answer.small_group_threshold
  const grouped = answer.customers === undefined || answer.customer_months === undefined || !Number.isSafeInteger(threshold) ? null : {
    threshold: count(threshold), customers: newestFirst(list(readCustomer)(answer.customers)), months: newestFirst(list(readCustomerMonth)(answer.customer_months)),
    work: newestFirst(list(readWork)(answer.movements)), quotas: newestFirst(list(readQuota)(answer.quotas)), lateUntil: optional(instant)(answer.late_counted_until),
  }
  if (grouped) {
    const key = ({ month, metric }: { month: string; metric: string }) => `${month} ${metric}`
    const available = new Set(grouped.months.filter(({ status }) => status === 'available').map(key))
    const shown = new Set(grouped.customers.map(key))
    if (asked.some(month => !grouped.months.some(entry => entry.month === month)) || new Set(grouped.months.map(key)).size !== grouped.months.length
      || available.size !== shown.size || [...shown].some(entry => !available.has(entry))) throw new MalformedAnswer('The customer months do not match their rows.')
  }
  return { provisional: flag(row(answer.pricing).provisional), environment_separated: flag(answer.environment_separated), grouped, caps: list(readCap)(answer.internal_caps) }
}

/** The last month whose customer use is closed: the backend waits one hour after it ends. */
export function lastClosedMonth(now: Date): string {
  const day = new Date(now.getTime() - 3_600_000)
  return shifted(day.toISOString().slice(0, 7), -1)
}

/** The first month there can be: the backend has none before it. */
export const FIRST_MONTH = '2000-01'

/** `last` and the months before it, newest first. */
export const monthsUpTo = (last: string, months: number): string[] => Array.from({ length: months }, (_, back) => shifted(last, -back))

function shifted(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7)
}

const MONTH = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' })
export const monthName = (month: string): string => MONTH.format(Date.parse(`${month}-01T00:00:00Z`))

const CREDITS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })
/** From thousandths of a credit. */
export const credits = (milli: number): string => CREDITS.format(milli / 1000)
