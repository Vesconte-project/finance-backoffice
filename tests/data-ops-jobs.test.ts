import assert from 'node:assert/strict'
import { test } from 'vitest'
import { isJobActive, isRepairableDomain, parseDataOpsJob, parseDataOpsJobList, recentFailedJobs, retryRefusal } from '../lib/data-ops-jobs'

const row = (overrides: Record<string, unknown> = {}) => ({
  job_id: 'dataops-1', status: 'failed', ticker: 'MARKET', region: null, exchange: null, analysis_type: 'data_ops_rebuild',
  created_at: '2026-12-01T10:00:00Z', started_at: null, finished_at: '2026-12-01T10:05:00Z', error_message: 'worker stopped',
  worker_job_id: 'task-1', result: { summary: 'x' },
  params: { domain: 'market', mode: 'rebuild_missing_only', dry_run: true, requested_scope_label: 'market / SPY',
    scope: { scope_type: 'ticker', ticker: 'SPY', region: null, series_key: null, start_date: null, end_date: null } }, ...overrides,
})

test('reads a job with its domain, mode, scope and dry run', () => {
  const job = parseDataOpsJob(row())
  assert.deepEqual([job.jobId, job.status, job.domain, job.mode, job.dryRun, job.scopeLabel, job.workerJobId, job.errorMessage],
    ['dataops-1', 'failed', 'market', 'rebuild_missing_only', true, 'market / SPY', 'task-1', 'worker stopped'])
})

test('missing parameters stay unknown and the domain comes from the stored ticker', () => {
  const job = parseDataOpsJob(row({ params: null, ticker: 'RELEASE-CALENDAR', status: 'paused' }))
  assert.deepEqual([job.domain, job.mode, job.dryRun, job.status], ['release-calendar', null, null, 'unknown'])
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

test('only queued and running jobs are active', () => {
  assert.deepEqual(['queued', 'running', 'completed', 'failed', 'other'].map(status => isJobActive(parseDataOpsJob(row({ status })))),
    [true, true, false, false, false])
})

test('recent failures keep only the newest failed jobs', () => {
  const jobs = [row({ job_id: 'a', created_at: '2026-12-01T00:00:00Z' }), row({ job_id: 'ok', status: 'completed' }),
    row({ job_id: 'b', created_at: '2026-12-02T00:00:00Z' })].map(parseDataOpsJob)
  assert.deepEqual(recentFailedJobs(jobs).map(job => job.jobId), ['b', 'a'])
  assert.deepEqual(recentFailedJobs(jobs, 1).map(job => job.jobId), ['b'])
})

test('a retry is offered only for a failed repair the backend would accept', () => {
  assert.equal(retryRefusal(parseDataOpsJob(row())), null)
  const refused = [
    [{ status: 'completed' }, /Only failed/],
    [{ analysis_type: 'data_ops_series_upsert' }, /retired/],
    [{ params: { domain: 'macro', mode: 'rebuild_missing_only' } }, /cannot be repaired/],
    [{ params: { domain: 'release-calendar', mode: 'rebuild_missing_only' } }, /cannot be repaired/],
    [{ params: null }, /does not say/],
    [{ params: { domain: 'market', mode: 'wipe_rebuild', confirm_phrase: 'WIPE market' } }, /wipe job/],
  ] as const
  for (const [overrides, reason] of refused) assert.match(retryRefusal(parseDataOpsJob(row(overrides))) ?? '', reason)
})

test('a retry needs the exact mode, dry run and scope a new job would need', () => {
  const params = row().params
  const refusal = (overrides: Record<string, unknown>) => retryRefusal(parseDataOpsJob(row({ params: { ...params, dry_run: false, ...overrides } })))
  for (const scope of [{ scope_type: 'ticker', ticker: 'SPY' }, { scope_type: 'region', region: 'us', ticker: null }, { scope_type: 'whole_domain' },
    { scope_type: 'date_range', start_date: '2026-01-01', end_date: '2026-01-31' }]) assert.equal(refusal({ scope }), null)
  for (const scope of [undefined, null, {}, { scope_type: 'series_key', series_key: 'X' }, { scope_type: 'region' }, { scope_type: 'region', region: '' }, { scope_type: 'other' },
    { scope_type: 'ticker' }, { scope_type: 'whole_domain', ticker: 'SPY' }, { scope_type: 'date_range', start_date: '2026-01-01' }])
    assert.match(refusal({ scope }) ?? '', /exact scope/, JSON.stringify(scope))
  assert.match(refusal({ dry_run: null }) ?? '', /dry run/)
  assert.match(refusal({ mode: 'other' }) ?? '', /does not know/)
})

test('macro and release-calendar are not repairable (ENG-1298)', () => {
  assert.deepEqual(['market', 'fundamentals', 'earnings', 'macro', 'release-calendar', null].map(isRepairableDomain),
    [true, true, true, false, false, false])
})
