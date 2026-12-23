import { parsePrefectOverview, type OverviewFailure, type OverviewRefusal, type OverviewRun, type PrefectOverview } from '../answers/prefect-overview'
import type { HealthStatus } from './health'
import { flowName, flowOf } from './pipelines'
import { describeRefusal, refusalInMessage, type Refusal } from './refusal'

// The runs of Prefect as a page may have them. The message of a run stops here: only the
// code of a refusal, or the type of an error, goes on.

export const RUN_FILTERS = ['failed', 'refused', 'running', 'completed', 'other'] as const
export type RunFilter = typeof RUN_FILTERS[number]

export type RunState = {
  status: HealthStatus
  filter: RunFilter
  // Whether the run is over. Null: its state is not known here.
  ended: boolean | null
  // The served word when it is not known here, to show in Mono.
  raw: string | null
}
export type Run = {
  id: string; name: string
  // The last part of the deployment, which is the value of the filter, and its name.
  flow: string | null; flowName: string | null
  state: RunState
  startedAt: string | null; endedAt: string | null
  stateName: string | null
  refusal: Refusal | null
  // Only the later backend says it (C2).
  errorType: string | null
  url: string | null
}
export type LateRun = Pick<Run, 'id' | 'name' | 'flow' | 'flowName' | 'state' | 'url'> & { expectedAt: string | null }

// `more`: the list was cut, or part of it was not read.
export type RunList<T> = { runs: T[]; more: boolean }
export type Runs = {
  uiUrl: string | null
  generatedAt: string
  // Null when it was not read, here and below.
  latest: RunList<Run> | null
  // Failures and refusals that are not in `latest`.
  earlier: RunList<Run> | null
  // Undefined on a backend that does not send it yet (C2).
  // `from`: a run expected before that is not in the list.
  late: RunList<LateRun> & { from: string | null } | null | undefined
}

// What the backend asks Prefect for.
const LATEST_LIMIT = 50, FAILURES_LIMIT = 25

const known = (status: HealthStatus, filter: RunFilter, ended: boolean): RunState => ({ status, filter, ended, raw: null })
const STATES = new Map<string, RunState>([
  ['FAILED', known({ status: 'failed', label: 'Failed' }, 'failed', true)], ['CRASHED', known({ status: 'failed', label: 'Crashed' }, 'failed', true)],
  ['REFUSED', known({ status: 'refused', label: 'Refused' }, 'refused', true)], ['COMPLETED', known({ status: 'normal', label: 'Completed' }, 'completed', true)],
  ['CANCELLED', known({ status: 'unknown', label: 'Cancelled' }, 'other', true)], ['CANCELLING', known({ status: 'unknown', label: 'Cancelling' }, 'other', false)],
  ['RUNNING', known({ status: 'running', label: 'Running' }, 'running', false)], ['PENDING', known({ status: 'queued', label: 'Pending' }, 'other', false)],
  ['PAUSED', known({ status: 'unknown', label: 'Paused' }, 'other', false)], ['AWAITING_RETRY', known({ status: 'queued', label: 'Waiting to retry' }, 'other', false)],
  ['NOT_STARTED', known({ status: 'unknown', label: 'Not started' }, 'other', false)],
])

const stateOf = (word: string | null | undefined): RunState => STATES.get((word ?? '').toUpperCase()) ?? { status: { status: 'unknown', label: 'Not verified' }, filter: 'other', ended: null, raw: word ?? null }

// `outcome` decides when the backend sends it. Before that, SCHEDULED is several things.
function wordOf({ outcome, stateType, stateName, startTime }: OverviewRun): string | null {
  if (outcome != null) return outcome
  if (stateType === 'SCHEDULED' && stateName === 'AwaitingRetry') return 'awaiting_retry'
  return stateType === 'SCHEDULED' && !startTime ? 'not_started' : stateType
}

const flowsOf = (deploymentName: string | null) => { const flow = flowOf(deploymentName); return { flow, flowName: flow && flowName(flow) } }

function readRun(run: OverviewRun, failure: OverviewFailure | undefined, later: boolean): Run {
  const word = wordOf(run), message = failure?.message ?? null
  // Without that message, because it was not read or is not served, a refusal cannot be told
  // from a failure and stays what Prefect says: failed.
  const refused = run.outcome == null && word === 'FAILED' ? refusalInMessage(message) : null
  const state = stateOf(refused ? 'refused' : word)
  return {
    id: run.id, name: run.name, ...flowsOf(run.deploymentName), state, startedAt: run.startTime, endedAt: run.endTime, stateName: run.stateName,
    refusal: state.filter === 'refused' ? describeRefusal(refused ?? run.refusalCode) : null,
    // Before C2 one word can still be the free text of the run.
    errorType: later && state.filter === 'failed' && message && /^[A-Za-z_]\w{0,127}$/.test(message) ? message : null,
    url: run.url,
  }
}

const readRefusal = (run: OverviewRefusal): Run => readRun({ ...run, stateType: null, stateName: null, outcome: 'refused' }, undefined, true)

const newestFirst = (a: Run, b: Run) => (b.startedAt ? Date.parse(b.startedAt) : 0) - (a.startedAt ? Date.parse(a.startedAt) : 0)

export function readRuns({ uiUrl, generatedAt, recentRuns, recentFailures, recentFailuresTruncated, recentRefusals, lateRuns, lateRunsTruncated, lateRunsFrom }: PrefectOverview): Runs {
  const failures = new Map((recentFailures ?? []).map(run => [run.id, run]))
  const later = recentRefusals !== undefined
  const latest = recentRuns?.map(run => readRun(run, failures.get(run.id), later)) ?? null
  const listed = new Set(latest?.map(({ id }) => id))
  const refusals = (recentRefusals ?? []).map(readRefusal), refused = new Set(refusals.map(({ id }) => id))
  const earlier = [...[...failures.values()].filter(({ id }) => !refused.has(id)).map(run => readRun(run, run, later)), ...refusals].filter(({ id }) => !listed.has(id)).sort(newestFirst)
  const unread = recentFailures === null || recentRefusals === null
  return {
    uiUrl, generatedAt,
    latest: latest && { runs: latest, more: latest.length >= LATEST_LIMIT },
    earlier: unread && !earlier.length ? null : { runs: earlier, more: unread || (recentFailuresTruncated ?? failures.size + refused.size >= FAILURES_LIMIT) },
    late: lateRuns && { runs: lateRuns.map(run => ({ id: run.id, name: run.name, ...flowsOf(run.deploymentName), state: stateOf(run.outcome), expectedAt: run.expectedStartTime, url: run.url })), more: lateRunsTruncated !== false, from: lateRunsFrom ?? null },
  }
}

// For `readState`: the page never holds the answer with the messages.
export const parseRuns = (payload: unknown): Runs => readRuns(parsePrefectOverview(payload))

// The seconds of a run that is over, or since when one is running. Null: not known.
export function runDuration({ state, startedAt, endedAt }: Pick<Run, 'state' | 'startedAt' | 'endedAt'>): { seconds: number } | { since: string } | null {
  if (!startedAt) return null
  if (state.filter === 'running') return { since: startedAt }
  const seconds = state.ended && endedAt ? (Date.parse(endedAt) - Date.parse(startedAt)) / 1000 : -1
  return seconds < 0 ? null : { seconds }
}
