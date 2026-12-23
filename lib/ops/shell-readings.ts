import { cache } from 'react'
import { unstable_rethrow } from 'next/navigation'
import type { NavigationCounts } from '@/components/shell/navigation'
import type { SourceReading } from '@/components/shell/StatusBar'
import { isPermitted, type ReadOperationId } from '../admin-api/operations'
import { parseOpsPipelines } from '../answers/ops-pipelines'
import { parseTickerRequests } from '../answers/tickers-requests'
import { parseDataOpsJobList } from '../data-ops-jobs'
import { JOBS_QUERY, navigationCounts, PENDING_QUERY } from './counters'
import { readState, type ReadState } from './read'
import { answerSource, pipelineSources } from './sources'

// What the shell reads by itself, on the server. A page that shows one of these answers
// calls the same function, so one render asks the backend once.

export const readPipelines = cache(() => readState('ops.pipelines', {}, parseOpsPipelines))
export const readPendingRequests = cache(() => readState('tickers.requests', { query: PENDING_QUERY }, parseTickerRequests))
export const readRecentJobs = cache(() => readState('data-ops.jobs.list', { query: JOBS_QUERY }, parseDataOpsJobList))

export const SHELL_WAIT_MS = 8000

const ANSWERS = [['pipelines', 'Pipelines', 'ops.pipelines'], ['requests', 'Requests', 'tickers.requests'], ['jobs', 'Jobs', 'data-ops.jobs.list']] as const

/** What the status bar says until the readings arrive. */
export function awaitedSources(permissions: readonly string[]): SourceReading[] {
  return ANSWERS.filter(([, , operation]) => isPermitted(operation, permissions)).map(([id, label]) => ({ id, label, state: 'reading', readAt: null }))
}

/** `now`: the clock of the layout. It never fails: what was not read has no number and says why. */
export async function shellReadings(permissions: readonly string[], now: Date): Promise<{ counts: NavigationCounts; sources: SourceReading[] }> {
  // Without the permission the link is hidden too, and asking would only record a refusal.
  const ask = <T>(id: ReadOperationId, read: () => Promise<ReadState<T>>): Promise<ReadState<T>> | ReadState<T> =>
    isPermitted(id, permissions) ? inTime(read()) : { state: 'no_permission', permissions: [] }
  const [pipelines, pending, jobs] = await Promise.all([
    ask('ops.pipelines', readPipelines), ask('tickers.requests', readPendingRequests), ask('data-ops.jobs.list', readRecentJobs)])
  return {
    counts: navigationCounts({ pipelines, pending, jobs: { reading: jobs, now, limit: JOBS_QUERY.limit } }),
    sources: [...pipelineSources(pipelines), answerSource('requests', 'Requests', pending), answerSource('jobs', 'Jobs', jobs)],
  }
}

// Only the shell stops waiting. The reading goes on for a page that uses it.
async function inTime<T>(reading: Promise<ReadState<T>>): Promise<ReadState<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([reading, new Promise<ReadState<T>>(resolve => { timer = setTimeout(() => resolve({ state: 'unavailable' }), SHELL_WAIT_MS) })])
  } catch (error) {
    unstable_rethrow(error)
    // The session ended: the page is the one that goes to the sign-in.
    return { state: 'unavailable' }
  } finally { clearTimeout(timer) }
}
