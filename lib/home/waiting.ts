import type { AccessRoles } from '../answers/access-roles'
import type { Coverage } from '../answers/data-control-coverage'
import type { TickerRequests } from '../answers/tickers-requests'
import { cutHref, plansToDecide } from '../data/history-cut-view'
import type { Quality } from '../data/quality'
import type { DataOpsJob } from '../data-ops-jobs'
import { ownAccessEnd } from '../ops/access'
import { failedJobs, JOBS_QUERY, pendingRequests, suspensionsPastReview, type Count } from '../ops/counters'
import { tickersWithGaps } from '../ops/coverage'
import type { ReadState } from '../ops/read'

export type WaitingReadings = { jobs: ReadState<DataOpsJob[]>; pending: ReadState<TickerRequests>; suspended: ReadState<TickerRequests>; coverage: ReadState<Coverage>; roles: ReadState<AccessRoles>; quality: ReadState<Quality> }
// Null: not known.
export type WaitingRow = { label: string; href: string; value: Count | { until: string } | null }

// A zero that was read has no row. What was not read always has one.
export function waitingRows({ jobs, pending, suspended, coverage, roles, quality }: WaitingReadings, userId: string, now: Date): WaitingRow[] {
  const gaps = coverage.state === 'ok' ? tickersWithGaps(coverage.data) : null
  const end = roles.state === 'ok' ? ownAccessEnd(roles.data, userId) : { state: 'not_known' as const }
  // A backend without the quality answer is older than the cuts: nothing waits on it.
  const plans = quality.state === 'ok' ? plansToDecide(quality.data.cuts) : quality.state === 'not_served' ? { count: 0, more: false, symbol: null } : null
  const counts: WaitingRow[] = [
    { label: 'Cut histories to decide', href: plans?.symbol ? cutHref(plans.symbol) : '/data', value: plans && { count: plans.count, more: plans.more } },
    { label: 'Failed repair jobs, 8 days', href: '/data/jobs?state=failed', value: failedJobs(jobs, { now, limit: JOBS_QUERY.limit }) },
    { label: 'Ticker requests', href: '/universe/requests', value: pendingRequests(pending) },
    { label: 'Suspensions past review', href: '/universe/requests?status=suspended&review=overdue', value: suspensionsPastReview(suspended, now) },
    { label: 'Tickers with gaps', href: '/universe?view=gaps', value: gaps === null ? null : { count: gaps, more: false } },
  ]
  return [
    ...counts.filter(({ value }) => value === null || !('count' in value) || value.count > 0 || value.more),
    ...(end.state === 'later' ? [] : [{ label: 'Your access ends', href: '/access/admins', value: end.state === 'ends' ? { until: end.until } : null }]),
  ]
}

// Nothing anywhere is not a quiet day: it is what a reading without the right access looks like.
export function everythingIsZero({ jobs, pending, suspended, coverage }: WaitingReadings): boolean {
  return jobs.state === 'ok' && pending.state === 'ok' && suspended.state === 'ok' && coverage.state === 'ok'
    && !jobs.data.length && !pending.data.items.length && !suspended.data.items.length && coverage.data.summary.trackedTickers === 0
}
