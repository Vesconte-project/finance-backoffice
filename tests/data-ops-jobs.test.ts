import assert from 'node:assert/strict'
import { test } from 'vitest'
import { isRepairableDomain, jobRows, parseDataOpsJob, parseDataOpsJobList, recentFailedJobs } from '../lib/data-ops-jobs'

const row = (overrides: Record<string, unknown> = {}) => ({
  job_id: 'dataops-1', status: 'failed', ticker: 'MARKET', region: null, exchange: null, analysis_type: 'data_ops_rebuild',
  created_at: '2026-12-01T10:00:00Z', started_at: null, finished_at: '2026-12-01T10:05:00Z', error_message: 'worker stopped',
  worker_job_id: 'task-1', result: { summary: 'x' },
  params: { domain: 'market', mode: 'rebuild_missing_only', dry_run: true, requested_scope_label: 'market / SPY',
    scope: { scope_type: 'ticker', ticker: 'SPY', region: null, series_key: null, start_date: null, end_date: null } }, ...overrides,
})

test('reads a job with its domain, mode, scope and dry run', () => {
  const job = parseDataOpsJob(row())
  assert.deepEqual([job.jobId, job.status, job.domain, job.mode, job.dryRun, job.workerJobId, job.errorMessage],
    ['dataops-1', 'failed', 'market', 'rebuild_missing_only', true, 'task-1', 'worker stopped'])
  assert.deepEqual(job.scope, { type: 'ticker', ticker: 'SPY', region: null, seriesKey: null, startDate: null, endDate: null })
  assert.deepEqual([job.suspended, job.preview, job.rows, job.partsDone], [false, null, null, null])
})

test('missing parameters stay unknown and the domain comes from the stored ticker', () => {
  const job = parseDataOpsJob(row({ params: null, ticker: 'RELEASE-CALENDAR', status: 'paused' }))
  assert.deepEqual([job.domain, job.mode, job.dryRun, job.scope, job.status], ['release-calendar', null, null, null, 'unknown'])
})

test('the list is newest first and undated jobs go last', () => {
  const jobs = parseDataOpsJobList({ jobs: [row({ job_id: 'undated', created_at: null }), row({ job_id: 'old', created_at: '2026-11-01T00:00:00Z' }), row({ job_id: 'new' })] })
  assert.deepEqual(jobs.map(job => job.jobId), ['new', 'old', 'undated'])
  assert.deepEqual(parseDataOpsJobList({ jobs: [] }), [])
})

test('a malformed response is an error, never an empty history', () => {
  for (const payload of [null, {}, [], { jobs: null }, { jobs: [{}] }, { jobs: ['x'] }])
    assert.throws(() => parseDataOpsJobList(payload), /DATA_OPS_JOBS?_INVALID/)
})

test('a status that is not known here is unknown', () => {
  assert.deepEqual(['queued', 'running', 'completed', 'failed', 'other'].map(status => parseDataOpsJob(row({ status })).status), ['queued', 'running', 'completed', 'failed', 'unknown'])
})

// The three shapes of `result` after the job is created (finance-data-ops, rebuild/executor.py and progress.py).
const scope = { scope_type: 'region', ticker: null, region: 'eu', series_key: null, start_date: '2026-12-21', end_date: null }
const preview = { resolved_symbols: ['SAP.DE', 'MC.PA'], start_date: '2026-12-21', end_date: '2026-12-22', chunk_count: 5, chunks: [{}] }
const output = (overrides: Record<string, unknown> = {}) => ({ summary: 'x', metadata: {}, input: {}, output: { status: 'completed', dry_run: true, domain: 'market', mode: 'rebuild_from_start_date', preview, ...overrides } })

test('a write that stopped halfway has no parameters, and its plan says what it covered', () => {
  const job = parseDataOpsJob(row({ params: null, result: { plan: { mode: 'rebuild_from_start_date', scope }, progress: { completed_batches: 2 }, rows_written_total: 40 } }))
  assert.deepEqual([job.domain, job.mode, job.dryRun, job.scope?.region, job.scope?.startDate, job.status], ['market', 'rebuild_from_start_date', false, 'eu', '2026-12-21', 'failed'])
  assert.deepEqual([job.rows, job.partsDone], [null, null], 'a partial total is not the total')
  assert.equal(parseDataOpsJob(row({ params: null, result: { preview: { mode: 'm', scope }, progress: {} } })).scope?.type, 'region')
})

test('what the worker wrote at the end wins over a stale queued', () => {
  const job = parseDataOpsJob(row({ status: 'queued', params: null, result: output() }))
  assert.deepEqual([job.status, job.dryRun, job.mode, job.domain, job.rows], ['completed', true, 'rebuild_from_start_date', 'market', null])
  assert.deepEqual(job.preview, { symbols: ['SAP.DE', 'MC.PA'], startDate: '2026-12-21', endDate: '2026-12-22', parts: 5 })
  const suspended = parseDataOpsJob(row({ status: 'completed', result: output({ status: 'suspended' }) }))
  assert.deepEqual([suspended.status, suspended.suspended], ['unknown', true])
  assert.equal(parseDataOpsJob(row({ status: 'completed', result: output({ status: 'other' }) })).status, 'unknown')
})

test('rows and parts are the ones of a finished write, and an absent value is not zero', () => {
  const read = (run_summary: unknown) => { const job = parseDataOpsJob(row({ result: output({ dry_run: false, run_summary }) })); return [job.rows, job.partsDone] }
  assert.deepEqual(read({ rows_written_total: 0, batch_results: [{}, {}, {}, {}] }), [0, 4])
  for (const summary of [undefined, null, {}, { rows_written_total: '7', batch_results: 4 }, { rows_written_total: -1 }, { rows_written_total: 1.5 }]) assert.deepEqual(read(summary), [null, null])
  const odd = parseDataOpsJob(row({ result: output({ preview: { resolved_symbols: ['A', 1], start_date: 'yesterday', chunk_count: null } }) }))
  assert.deepEqual(odd.preview, { symbols: null, startDate: null, endDate: null, parts: null })
  assert.deepEqual(parseDataOpsJob(row({ result: output({ preview: { resolved_symbols: [] } }) })).preview?.symbols, [])
})

test('only a restoration has a decision, and one that does not say it is not known', () => {
  const decisionOf = (decision: unknown, mode = 'prefix_restore') => parseDataOpsJob(row({ status: 'completed', decision, params: { domain: 'market', mode, dry_run: false, scope: { scope_type: 'ticker', ticker: 'AF.PA' } } })).decision
  assert.deepEqual([decisionOf('approve'), decisionOf('reject'), decisionOf(null), decisionOf(undefined), decisionOf('maybe')], ['approve', 'reject', 'not_known', 'not_known', 'not_known'])
  assert.deepEqual([decisionOf(null, 'rebuild_from_start_date'), decisionOf(undefined, 'rebuild_from_start_date')], [null, null])
})

test('the failed jobs are the ones of the last 8 days, and a cut list may have more', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  const failed = (dates: (string | null)[], limit = 100) => {
    const result = recentFailedJobs(dates.map((created_at, index) => parseDataOpsJob(row({ job_id: String(index), created_at }))), { now, limit })
    return [result.jobs.map(job => job.jobId), result.more]
  }
  assert.deepEqual(failed(['2026-12-02T11:59:59Z', '2026-12-02T12:00:00Z', '2026-12-10T00:00:00Z', null]), [['2', '1', '3'], false])
  assert.deepEqual(failed(['2026-12-09T00:00:00Z', '2026-12-10T00:00:00Z'], 2), [['1', '0'], true])
  assert.deepEqual(failed(['2026-12-01T00:00:00Z', '2026-12-10T00:00:00Z'], 2), [['1'], false], 'the list reaches past the window')
  assert.deepEqual(recentFailedJobs([parseDataOpsJob(row({ status: 'completed' }))], { now, limit: 100 }), { jobs: [], more: false })
})

test('macro and release-calendar are not repairable', () => {
  assert.deepEqual(['market', 'fundamentals', 'earnings', 'macro', 'release-calendar', null].map(isRepairableDomain),
    [true, true, true, false, false, false])
})

test('a dry run never shows a number, and 0 needs a served count', () => {
  for (const rows of [0, null, 7]) assert.equal(jobRows({ status: 'completed', dryRun: true, rows }).show, 'Not counted')
  assert.deepEqual(jobRows({ status: 'completed', dryRun: false, rows: 0 }), { kind: 'number', show: '0', note: 'Completed with 0 rows. Check the data.' })
  assert.deepEqual(['1', '12'].map(rows => jobRows({ status: 'completed', dryRun: false, rows: Number(rows) }).note), ['Completed. The job reports 1 row written.', 'Completed. The job reports 12 rows written.'])
  for (const job of [{ status: 'completed', dryRun: false, rows: null }, { status: 'completed', dryRun: null, rows: 0 }, { status: 'failed', dryRun: false, rows: 0 }, { status: 'running', dryRun: false, rows: 0 }, { status: 'unknown', dryRun: false, rows: 0 }] as const) {
    assert.equal(jobRows(job).show, 'Not known')
    assert.doesNotMatch(jobRows(job).note ?? '', /0 rows/)
  }
})
