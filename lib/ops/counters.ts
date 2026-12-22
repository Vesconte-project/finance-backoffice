import type { OpsPipelines } from '../answers/ops-pipelines'
import type { TickerRequest, TickerRequests } from '../answers/tickers-requests'
import { recentFailedJobs, type DataOpsJob } from '../data-ops-jobs'
import { headline } from './health'
import type { ReadState } from './read'

// The three counters of the navigation, and the same numbers for Home. Null always means
// that the number is not known, and never becomes a zero.

// What each counter was asked with. A number may be a minimum when the list was cut there.
export const JOBS_QUERY = { limit: 100 } as const
export const PENDING_QUERY = { status: ['pending_validation'], limit: 200 } as const
export const SUSPENDED_QUERY = { status: ['suspended'], limit: 200 } as const

// `more`: the list was cut, so there may be others. It shows as "200+".
export type Count = { count: number; more: boolean }

export function pendingRequests(reading: ReadState<TickerRequests>): Count | null {
  if (reading.state !== 'ok') return null
  return { count: reading.data.items.filter(({ status }) => status === 'pending_validation').length, more: reading.data.next_cursor !== null }
}

// Whether the review of a suspended ticker is late. Null: no date that says it.
export function reviewOverdue({ review_overdue, review_by }: Pick<TickerRequest, 'review_overdue' | 'review_by'>, now: Date): boolean | null {
  return review_overdue ?? (review_by === null ? null : Date.parse(review_by) < now.getTime())
}

export function suspensionsPastReview(reading: ReadState<TickerRequests>, now: Date): Count | null {
  if (reading.state !== 'ok') return null
  const reviews = reading.data.items.filter(({ status }) => status === 'suspended').map(item => reviewOverdue(item, now))
  const count = reviews.filter(overdue => overdue).length, more = reading.data.next_cursor !== null
  // The rows that were not read could be late.
  return reviews.includes(null) || (more && !count) ? null : { count, more }
}

export function failedJobs(reading: ReadState<DataOpsJob[]>, { now, limit }: { now: Date; limit: number }): Count | null {
  if (reading.state !== 'ok') return null
  const { jobs, more } = recentFailedJobs(reading.data, { now, limit })
  // None among the ones read says nothing of the others.
  return more && !jobs.length ? null : { count: jobs.length, more }
}

// The numbers of one link of the navigation. Null when they were not read.
export type NavigationCount = { waiting?: number; waitingIsMinimum?: boolean; unverified?: number; problems?: number; problemsIsMinimum?: boolean } | null

// A page gives only the readings it made: the others keep the number they had.
export function navigationCounts({ pipelines, pending, jobs }: { pipelines?: ReadState<OpsPipelines>; pending?: ReadState<TickerRequests>; jobs?: { reading: ReadState<DataOpsJob[]>; now: Date; limit: number } }): Record<string, NavigationCount> {
  const counts: Record<string, NavigationCount> = {}
  if (pipelines) counts['/operations'] = pipelinesCount(pipelines)
  if (pending) {
    const requests = pendingRequests(pending)
    counts['/universe/requests'] = requests && { waiting: requests.count, waitingIsMinimum: requests.more }
  }
  if (jobs) {
    const failed = failedJobs(jobs.reading, jobs)
    counts['/data/jobs'] = failed && { problems: failed.count, problemsIsMinimum: failed.more }
  }
  return counts
}

function pipelinesCount(reading: ReadState<OpsPipelines>): NavigationCount {
  if (reading.state !== 'ok') return null
  const { problems, unverified, refused, suspected, unexplained } = headline(reading.data.pipelines, reading.data)
  return { problems, unverified: unverified + refused + suspected + (unexplained ? 1 : 0) }
}
