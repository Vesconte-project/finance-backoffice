import assert from 'node:assert/strict'
import { test } from 'vitest'
import { parseOpsPipelines, SOURCE_KEYS, type OpsPipelines } from '../lib/answers/ops-pipelines'
import { parseTickerRequests } from '../lib/answers/tickers-requests'
import { parseDataOpsJobList } from '../lib/data-ops-jobs'
import { failedJobs, navigationCounts, pendingRequests, suspensionsPastReview } from '../lib/ops/counters'
import { headline, NO_WRITE_CHECK, order, statusOf } from '../lib/ops/health'
import { clearsWhen, deploymentOf, effectLabel, effectOnReaders, flowName, flowOf, PIPELINE_KEYS, pipelineName, pipelineStep, stateNote, WITHOUT_WRITE_CHECK } from '../lib/ops/pipelines'
import type { ReadState } from '../lib/ops/read'

type Row = Record<string, unknown>
const NOW = '2026-12-22T09:00:00Z'
const clock = new Date(NOW)
const ID = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const ok = <T>(data: T): ReadState<T> => ({ state: 'ok', data })
const FAILURES: ReadState<never>[] = [{ state: 'not_served' }, { state: 'no_permission', permissions: [] }, { state: 'unavailable' }, { state: 'malformed' }, { state: 'rate_limited', retryAfter: 60 }, { state: 'invalid', status: 422, message: null }]

// The registry of the backend at da17fec (app/pipeline_registry.py): whether each pipeline
// is critical, and whether it leaves a receipt or a build that proves a write.
const REGISTRY: [key: string, critical: boolean, proof: boolean][] = [
  ['dataops-daily', true, false], ['market-daily.apac', true, true], ['market-daily.eu', true, true], ['market-daily.us', true, true], ['fundamentals-daily', true, true], ['earnings-daily', true, true], ['macro-daily', true, true],
  ['source-files-daily', false, true], ['release-calendar-daily', true, true], ['trading-calendar-daily', true, true], ['entity-identity-refresh', false, false], ['listing-lifecycle-probe', false, false], ['event-observations-daily', false, false],
  ['feature-build-daily', true, true], ['feature-event-observations-daily', false, false],
]

const run = (overrides: Row = {}): Row => ({ id: ID, state_type: 'COMPLETED', state_name: 'Completed', expected_start_at: '2026-12-21T18:00:00Z', started_at: '2026-12-21T18:00:00Z', ended_at: '2026-12-21T18:21:00Z', url: null, ...overrides })
const pipeline = (key: string, run_health_reason: string, overrides: Row = {}): Row => ({
  key, label: 'x', owner: 'data-ops', user_loss: 'x', critical: REGISTRY.find(([known]) => known === key)?.[1] ?? true,
  schedule: { kind: 'cron', times_utc: ['18:00'], weekdays: [1], triggered_by: key === 'feature-build-daily' ? 'dataops-daily' : null, live_state: 'active', matches_registry: true },
  run_health: 'UNKNOWN', run_health_reason, freshness: 'UNKNOWN', freshness_reason: 'no_watermark', evidence_quality: 'COMPLETE', headline: 'UNKNOWN',
  expected_at: '2026-12-21T18:00:00Z', next_expected_at: null, last_run: run(), evidence: [], ...overrides,
})
const answer = (pipelines: Row[], overrides: Row = {}): OpsPipelines => parseOpsPipelines({
  generated_at: NOW, summary: { headline: 'UNKNOWN' }, host_alarms: [], sources: SOURCE_KEYS.map(key => ({ key, status: 'ok', observed_at: NOW, error_code: null })),
  settled_sessions: [{ mic: 'XPAR', regions: ['eu'], session: '2026-12-21', as_of: '2026-12-21T17:00:00Z' }], pipelines, ...overrides,
})
const written = { time: (instant: string) => instant.slice(11, 16), day: (date: string) => `day ${date}`, duration: (seconds: number) => `${seconds / 60} min` }
const clears = (key: string, reason: string, overrides: Row = {}, whole: Row = {}, others: Row[] = []) => {
  const read = answer([pipeline(key, reason, overrides), ...others], whole)
  return clearsWhen(read.pipelines[0], read, written.day)
}

test('each pipeline of the registry has a name, an effect and a deployment', () => {
  assert.deepEqual([...PIPELINE_KEYS].sort(), REGISTRY.map(([key]) => key).sort())
  for (const key of PIPELINE_KEYS) {
    assert.notEqual(pipelineName(key), key)
    assert.ok(effectOnReaders(key) === 'Nothing visible' || effectOnReaders(key).includes(' may '), key)
  }
  assert.deepEqual([pipelineName('new-pipeline'), effectOnReaders('new-pipeline'), pipelineName('constructor')], ['new-pipeline', 'Effect not described', 'constructor'])
  assert.deepEqual([...new Set(PIPELINE_KEYS.map(deploymentOf))].sort(), ['dataops-daily', 'earnings-daily', 'entity-identity-refresh', 'event-observations-daily', 'feature-build-daily', 'feature-event-observations-daily',
    'fundamentals-daily', 'listing-lifecycle-probe', 'macro-daily', 'market-daily', 'release-calendar-daily', 'source-files-daily', 'trading-calendar-daily'])
})

test('the pipelines without a write check are the ones of the registry', () => {
  assert.deepEqual(NO_WRITE_CHECK, REGISTRY.filter(([, critical, proof]) => critical && !proof).map(([key]) => key))
  assert.deepEqual([...WITHOUT_WRITE_CHECK].sort(), REGISTRY.filter(([, , proof]) => !proof).map(([key]) => key).sort())
})

test('a flow has the name of its pipeline, unless several share it', () => {
  assert.deepEqual(['dataops_market_daily/market-daily', 'x/release-calendar-daily', 'y/ticker-onboarding', 'alone', '', null].map(flowOf), ['market-daily', 'release-calendar-daily', 'ticker-onboarding', 'alone', null, null])
  assert.deepEqual(['market-daily', 'release-calendar-daily', 'ticker-onboarding'].map(flowName), ['Market prices', 'Release calendar', 'ticker-onboarding'])
})

test('the next step takes its values from the row and its parent', () => {
  const step = (rows: Row[], overrides: Row = {}) => { const read = answer(rows, overrides); const next = pipelineStep(read.pipelines[0], read, written); assert.ok(next); return next }
  assert.equal(step([pipeline('release-calendar-daily', 'run_failed', { headline: 'FAILED' })]).line, 'failed after 21 min')
  for (const last_run of [run({ started_at: null }), run({ ended_at: '2026-12-21T17:00:00Z' })]) assert.equal(step([pipeline('release-calendar-daily', 'run_failed', { headline: 'FAILED', last_run })]).line, 'failed')
  const child = pipeline('feature-build-daily', 'not_triggered_or_not_seen', { last_run: null }), waiting = step([child, pipeline('dataops-daily', 'run_failed')])
  assert.deepEqual([waiting.line, waiting.since, waiting.action], ['no run seen. Nightly sources starts it', '2026-12-21T18:21:00Z', 'See Nightly sources'])
  assert.equal(step([child]).since, '2026-12-21T18:00:00Z')
  const stale = pipeline('market-daily.eu', 'run_returned_rows', { headline: 'STALE', evidence: [{ source: 'watermarks', kind: 'watermark_date', status: 'ok', value: '2026-12-18', observed_at: null }] })
  const behind = step([stale])
  assert.deepEqual([behind.line, behind.since, behind.sinceServed, behind.pane], ['is behind. Data stops at day 2026-12-18', null, false, 'The newest price is from day 2026-12-18. The day 2026-12-21 session has closed.'])
  assert.equal(step([stale], { settled_sessions: [] }).pane, 'The data is older than the last closed session.')
  assert.equal(step([pipeline('release-calendar-daily', 'schedule_not_active')]).pane, 'Prefect does not report an active schedule. Ask data-ops if this is planned.')
})

test('a row that asks for nothing has no next step, and nothing to clear', () => {
  const running = { last_run: run({ state_type: 'RUNNING', state_name: 'Running', ended_at: null }) }, idle = pipeline('release-calendar-daily', 'x').schedule as Row
  for (const [key, reason, overrides] of [['earnings-daily', 'run_in_progress', running], ['macro-daily', 'run_in_progress', { last_run: run({ state_type: 'PENDING' }) }], ['feature-build-daily', 'waiting_for_parent', { last_run: null }], ['release-calendar-daily', 'run_returned_rows', {}],
    ['listing-lifecycle-probe', 'output_not_verified', {}], ['release-calendar-daily', 'disabled_on_purpose', { headline: 'NOT_DUE', schedule: { ...idle, live_state: 'inactive' } }]] as const) {
    const read = answer([pipeline(key, reason, overrides)])
    assert.deepEqual([pipelineStep(read.pipelines[0], read, written), clearsWhen(read.pipelines[0], read, written.day)], [null, undefined], key)
  }
  const read = answer([pipeline('release-calendar-daily', 'disabled_on_purpose', { headline: 'NOT_DUE', last_run: null })])
  assert.equal(statusOf(read.pipelines[0]).label, 'Not verified')
  assert.equal(pipelineStep(read.pipelines[0], read, written)?.pane, 'The registry says this pipeline is off, but its schedule is active.')
  assert.equal(clearsWhen(read.pipelines[0], read, written.day), 'The registry and the schedule agree')
  assert.equal(clears('release-calendar-daily', 'run_returned_rows', { headline: 'NEW' }), null)
})

test('what clears a row follows its reason and its proof', () => {
  for (const reason of ['output_not_verified', 'partial_output', 'run_cancelled', 'receipt_ambiguous', 'no_run_seen_tolerance_undecided', 'run_not_started', 'run_cancelling']) {
    assert.equal(clears('fundamentals-daily', reason), 'A run reports rows written', reason)
    if (reason !== 'output_not_verified') assert.equal(clears('dataops-daily', reason), 'A full run completes', reason)
    assert.equal(clears('listing-lifecycle-probe', reason), reason === 'output_not_verified' ? undefined : 'A run completes', reason)
  }
  for (const state_type of ['PAUSED', 'NEW']) assert.equal(clears('release-calendar-daily', 'run_in_progress', { last_run: run({ state_type }) }), 'A run reports rows written')
  for (const reason of ['run_failed', 'build_failed', 'not_triggered_or_not_seen', 'run_refused', 'run_source_unavailable', 'new_reason']) assert.equal(clears('feature-build-daily', reason, {}, {}, [pipeline('dataops-daily', 'output_not_verified')]), 'All three builds for day 2026-12-21 succeed', reason)
  assert.equal(clears('release-calendar-daily', 'schedule_not_active'), 'The schedule is active and a run is seen')
  for (const reason of ['run_source_unavailable', 'output_source_unavailable']) assert.equal(clears('release-calendar-daily', reason), 'The source answers again')
  for (const reason of ['run_refused', 'MAINTENANCE_ACTIVE_FLOW']) assert.equal(clears('release-calendar-daily', reason), 'A run is admitted and completes')
  assert.equal(clears('market-daily.eu', 'run_returned_rows', { headline: 'STALE' }), 'The data date reaches day 2026-12-21')
  assert.equal(clears('market-daily.eu', 'run_returned_rows', { headline: 'STALE' }, { settled_sessions: [] }), 'The data date reaches the last closed session')
  assert.equal(clears('release-calendar-daily', 'new_reason'), null)
  assert.equal(clears('new-pipeline', 'run_failed', { headline: 'FAILED' }), null, 'its proof is not known')
  for (const [key, reason] of [['release-calendar-daily', 'waiting_for_parent'], ['release-calendar-daily', 'run_returned_rows'], ['dataops-daily', 'output_not_verified'], ['feature-build-daily', 'run_returned_rows'], ['event-observations-daily', 'schedule_retired']]) assert.equal(clears(key, reason), undefined, key + reason)
})

test('the builds are the ones of the day on which their parent started', () => {
  const due = '2026-12-21T23:10:00Z'
  const night = (last_run: Row | null, overrides: Row = {}) => clears('feature-build-daily', 'build_failed', { expected_at: due }, {}, [pipeline('dataops-daily', 'output_not_verified', { expected_at: due, last_run, ...overrides })])
  const scheduled = run({ expected_start_at: due, started_at: '2026-12-21T23:10:05Z' })
  assert.equal(night(scheduled), 'All three builds for day 2026-12-21 succeed')
  assert.equal(night({ ...scheduled, started_at: '2026-12-22T00:20:00Z', ended_at: '2026-12-22T01:00:00Z' }), 'All three builds for day 2026-12-22 succeed')
  // The backend keeps the night of the scheduled run when a later one replaces it.
  const replacement = run({ expected_start_at: '2026-12-22T08:00:00Z', started_at: '2026-12-22T08:00:00Z' })
  for (const unknown of [night(null), night({ ...scheduled, started_at: null }), night(replacement), night(scheduled, { expected_at: '2026-12-20T23:10:00Z' }), clears('feature-build-daily', 'build_failed'), clears('feature-build-daily', 'build_failed', { expected_at: null })])
    assert.equal(unknown, 'All three builds succeed')
})

test('how long the data is behind does not follow the last look at the calendar', () => {
  const rows = ['market-daily.eu', 'market-daily.apac'].map(key => pipeline(key, 'run_returned_rows', { headline: 'STALE' }))
  const read = (as_of: string) => answer(rows, { settled_sessions: [{ mic: 'XPAR', regions: ['eu'], session: '2026-12-21', as_of }] })
  const [first, later] = ['2026-12-21T17:00:00Z', '2026-12-22T08:00:00Z'].map(read)
  assert.deepEqual(pipelineStep(first.pipelines[0], first, written), pipelineStep(later.pipelines[0], later, written))
  assert.deepEqual(order(first.pipelines).map(({ key }) => key), ['market-daily.apac', 'market-daily.eu'])
})

test('the label of the effect and the note of a quiet row follow the group', () => {
  const read = (key: string, reason: string, overrides: Row = {}) => answer([pipeline(key, reason, overrides)]).pipelines[0]
  assert.deepEqual([['release-calendar-daily', 'run_cancelled'], ['release-calendar-daily', 'waiting_for_parent'], ['listing-lifecycle-probe', 'run_cancelled'], ['release-calendar-daily', 'run_returned_rows'], ['event-observations-daily', 'schedule_retired']].map(([key, reason]) => effectLabel(read(key, reason))),
    ['Effect on readers', 'Effect on readers', 'Effect on readers', 'If it fails', 'If it fails'])
  assert.equal(stateNote(read('release-calendar-daily', 'run_in_progress', { last_run: run({ state_type: 'PENDING' }) })), 'The run is pending in Prefect.')
  assert.equal(stateNote(read('release-calendar-daily', 'run_awaiting_retry')), 'The run stopped and will be tried again.')
  assert.equal(stateNote(read('event-observations-daily', 'schedule_retired', { headline: 'NOT_DUE' })), 'This pilot was retired.')
  assert.equal(stateNote(read('release-calendar-daily', 'run_failed', { headline: 'FAILED' })), null)
})

// --- The counters

const request = (overrides: Row = {}): Row => ({ registry_key: 'ABC|eu|XPAR', input_symbol: 'ABC', normalized_symbol: null, exchange: null, exchange_mic: 'XPAR', currency: null, region: 'eu', instrument_type: 'equity',
  status: 'pending_validation', validation_status: 'pending', promotion_status: 'pending', validation_reason: null, last_validated_at: null, updated_at: NOW,
  suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, ...overrides })
const requests = (items: Row[], next_cursor: string | null = null) => ok(parseTickerRequests({ items, next_cursor }))
const suspended = (review_by: string | null, overrides: Row = {}) => request({ status: 'suspended', review_by, ...overrides })
const job = (status: string, created_at: string | null = NOW): Row => ({ job_id: `job-${status}-${created_at}`, status, created_at })
const jobs = (...rows: Row[]) => ok(parseDataOpsJobList({ jobs: rows }))

test('a source that was not read has no counter, and a zero is a zero', () => {
  for (const failure of FAILURES) {
    assert.deepEqual(navigationCounts({ pipelines: failure, pending: failure, jobs: { reading: failure, now: clock, limit: 100 } }), { '/operations': null, '/universe/requests': null, '/data/jobs': null })
    assert.deepEqual([pendingRequests(failure), suspensionsPastReview(failure, clock), failedJobs(failure, { now: clock, limit: 100 })], [null, null, null])
  }
  assert.deepEqual(navigationCounts({ pipelines: ok(answer([pipeline('release-calendar-daily', 'run_returned_rows')])), pending: requests([]), jobs: { reading: jobs(), now: clock, limit: 100 } }),
    { '/operations': { problems: 0, unverified: 0 }, '/universe/requests': { waiting: 0, waitingIsMinimum: false }, '/data/jobs': { problems: 0, problemsIsMinimum: false } })
  assert.deepEqual(navigationCounts({ pending: requests([request()]) }), { '/universe/requests': { waiting: 1, waitingIsMinimum: false } }, 'a page gives only what it read')
})

test('the navigation has the numbers of the title', () => {
  const read = answer([pipeline('release-calendar-daily', 'run_failed', { headline: 'FAILED' }), pipeline('macro-daily', 'run_refused'), pipeline('earnings-daily', 'run_in_progress', { last_run: run({ state_type: 'CANCELLING' }) })],
    { host_alarms: [{ kind: 'stuck-run', code: 'RUN_PROCESS_ABSENT', certainty: 'confirmed', observed_at: NOW, pending: false }, { kind: 'stuck-run', code: 'RUN_HEARTBEAT_ABSENT', certainty: 'suspected', observed_at: NOW, pending: false }] })
  assert.equal(headline(read.pipelines, read).h1, '2 pipeline problems, 1 possible pipeline problem, 1 refused, 1 not verified')
  assert.deepEqual(navigationCounts({ pipelines: ok(read) }), { '/operations': { problems: 2, unverified: 3 } })
  assert.equal(statusOf(read.pipelines[2]).label, 'Cancelling')
})

test('a summary that nothing listed explains leaves a mark in the navigation', () => {
  for (const word of ['MISSED_RUN', 'NEW_WORD']) {
    const read = answer([pipeline('release-calendar-daily', 'run_returned_rows')], { summary: { headline: word } })
    assert.equal(headline(read.pipelines, read).h1, 'Pipeline problem reported, not listed')
    assert.deepEqual(navigationCounts({ pipelines: ok(read) }), { '/operations': { problems: 0, unverified: 1 } })
  }
  const listed = answer([pipeline('release-calendar-daily', 'run_failed', { headline: 'FAILED' })], { summary: { headline: 'FAILED' } })
  assert.deepEqual(navigationCounts({ pipelines: ok(listed) }), { '/operations': { problems: 1, unverified: 0 } })
})

test('only pending requests wait, and a cut list is a minimum', () => {
  assert.deepEqual(pendingRequests(requests([request(), request({ status: 'rejected' })])), { count: 1, more: false })
  assert.deepEqual(pendingRequests(requests(Array(200).fill(request()), 'next')), { count: 200, more: true })
})

test('a suspension is late by its date, with or without the later field', () => {
  const late = suspended('2026-12-20T00:00:00Z'), due = suspended('2027-01-20T00:00:00Z')
  assert.deepEqual(suspensionsPastReview(requests([late, due, request()]), clock), { count: 1, more: false })
  assert.deepEqual(suspensionsPastReview(requests([{ ...late, review_overdue: true }, { ...due, review_overdue: false }]), clock), { count: 1, more: false })
  assert.deepEqual(suspensionsPastReview(requests([due]), clock), { count: 0, more: false })
  assert.equal(suspensionsPastReview(requests([late, suspended(null)]), clock), null)
  assert.deepEqual(suspensionsPastReview(requests([late], 'next'), clock), { count: 1, more: true })
  assert.equal(suspensionsPastReview(requests([due], 'next'), clock), null, 'the others could be late')
})

test('the failed jobs are the ones of 8 days, and none in a cut list is not zero', () => {
  const query = { now: clock, limit: 100 }
  assert.deepEqual(failedJobs(jobs(job('failed'), job('failed', null), job('failed', '2026-12-13T08:59:59Z'), job('completed')), query), { count: 2, more: false })
  assert.deepEqual(failedJobs(jobs(...Array(100).fill(job('failed'))), query), { count: 100, more: true })
  assert.equal(failedJobs(jobs(...Array(100).fill(job('completed'))), query), null)
  const cut = jobs(...Array(98).fill(job('completed')), job('failed'), job('failed'))
  assert.deepEqual([failedJobs(cut, query), navigationCounts({ jobs: { reading: cut, ...query } })], [{ count: 2, more: true }, { '/data/jobs': { problems: 2, problemsIsMinimum: true } }])
})
