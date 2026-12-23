import { asRecord } from './payload'

// Pure rules for the data-ops repair jobs served by
// /v1/admin/analyst/data-ops/rebuild-jobs: the scope of a new one, the list and its states.

export type DataOpsJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'unknown'

export type DataOpsJobScope = { type: string; ticker: string | null; region: string | null; seriesKey: string | null; startDate: string | null; endDate: string | null }

// What a finished job says it covers. A null was not said; an empty list was.
export type DataOpsJobPreview = { symbols: string[] | null; startDate: string | null; endDate: string | null; parts: number | null }

// What the first word of the error says. `no_answer`: the backend sent the job and its worker did not answer in time.
export type DataOpsJobErrorKind = 'no_answer' | 'no_data'

// The tickers or series that gave no data, each with the reason of the worker, and how many were asked for.
export type DataOpsJobWithoutData = { items: { name: string; reason: string | null }[]; total: number | null; isSeries: boolean }

// The internal id of who asked. Null: the job was stored without it. The other two are a backend
// that does not say it yet, and a value that is no id and does not go on.
export type DataOpsJobAuthor = { id: string } | 'not_served' | 'not_readable' | null

// What was decided about a cut history. Only a restoration has one: null is every other job, and
// `not_known` a restoration that does not say it.
export type DataOpsJobDecision = 'approve' | 'reject' | 'not_known' | null
export const RESTORE_MODE = 'prefix_restore'

// Null always means that the job does not say.
export type DataOpsJob = {
  jobId: string
  status: DataOpsJobStatus
  // The worker ended without loading anything because the ticker is suspended.
  suspended: boolean
  analysisType: string
  domain: string | null
  mode: string | null
  // Read before the state: a rejection is a job that was `completed` from the start and never ran.
  decision: DataOpsJobDecision
  dryRun: boolean | null
  scope: DataOpsJobScope | null
  preview: DataOpsJobPreview | null
  // Only the total of a finished write. The one of a write in progress is partial.
  rows: number | null
  // The parts a finished write went through. A dry run has none.
  partsDone: number | null
  // Only recent jobs say these two, so a null says nothing about the job.
  withoutData: DataOpsJobWithoutData | null
  rowsDeleted: number | null
  createdAt: string | null
  startedAt: string | null
  finishedAt: string | null
  // Free text of the worker, only for the panel and the page of the job.
  errorMessage: string | null
  errorKind: DataOpsJobErrorKind | null
  workerJobId: string | null
  requestedBy: DataOpsJobAuthor
}

const KNOWN_STATUSES: ReadonlySet<string> = new Set(['queued', 'running', 'completed', 'failed'])

// The backend refuses every repair of macro and release-calendar with 410, so only
// these domains can be repaired.
export const REPAIRABLE_DOMAINS = ['market', 'fundamentals', 'earnings'] as const

// A preview resolves the same symbols and blocks in every mode, so there is one. Never
// wipe_rebuild, which deletes rows.
export const REPAIR_MODES = ['rebuild_from_start_date'] as const

// Not series_key nor date_range: for the repairable domains the worker takes every active
// symbol. The dates go with each of these.
export const REPAIR_SCOPES = ['ticker', 'region', 'whole_domain'] as const

// Why a scope would reach other rows than the ones it names, or null when it is exact.
export function scopeRefusal(scope: { scope_type: string; ticker?: string | null; region?: string | null; start_date: string; end_date: string }): string | null {
  if ((scope.scope_type === 'ticker') !== Boolean(scope.ticker)) return 'scope.ticker goes with the ticker scope, and only with it.'
  if ((scope.scope_type === 'region') !== Boolean(scope.region)) return 'scope.region goes with the region scope, and only with it.'
  if (scope.start_date > scope.end_date) return 'scope.start_date must not be after scope.end_date.'
  return null
}

export function isRepairableDomain(domain: string | null): domain is typeof REPAIRABLE_DOMAINS[number] {
  return REPAIRABLE_DOMAINS.some(repairable => repairable === domain)
}

// While a write runs, or after it stopped halfway, `params` is null and `result` has
// the plan and the progress. When the worker ends, `result.output` has what it did.
export function parseDataOpsJob(payload: unknown): DataOpsJob {
  const row = asRecord(payload)
  const jobId = text(row?.job_id)
  if (!row || !jobId) throw new Error('DATA_OPS_JOB_INVALID')
  const params = asRecord(row.params), result = asRecord(row.result)
  const output = asRecord(result?.output), plan = asRecord(result?.plan), draft = asRecord(result?.preview)
  const summary = asRecord(output?.run_summary), errorMessage = text(row.error_message)
  const mode = firstText(params?.mode, output?.mode, plan?.mode, draft?.mode)
  const dryRun = [params?.dry_run, output?.dry_run].find(value => typeof value === 'boolean')
  return {
    jobId,
    status: readStatus(row.status, output?.status),
    suspended: output?.status === 'suspended',
    analysisType: text(row.analysis_type) ?? 'unknown',
    // The backend stores the domain in upper case in `ticker`.
    domain: firstText(params?.domain, output?.domain, row.ticker)?.toLowerCase() ?? null,
    mode,
    decision: row.decision === 'approve' || row.decision === 'reject' ? row.decision : mode === RESTORE_MODE || (row.decision !== undefined && row.decision !== null) ? 'not_known' : null,
    // Only a write records its progress.
    dryRun: typeof dryRun === 'boolean' ? dryRun : asRecord(result?.progress) ? false : null,
    scope: readScope(params?.scope) ?? readScope(plan?.scope) ?? readScope(draft?.scope),
    preview: readPreview(output?.preview),
    rows: count(summary?.rows_written_total),
    partsDone: Array.isArray(summary?.batch_results) ? summary.batch_results.length : null,
    withoutData: readWithoutData(summary ?? result),
    rowsDeleted: count(result?.rows_deleted_total),
    createdAt: text(row.created_at),
    startedAt: text(row.started_at),
    finishedAt: text(row.finished_at),
    errorMessage,
    errorKind: errorMessage?.startsWith('worker_answer_unknown:') ? 'no_answer' : errorMessage?.startsWith('no_data:') ? 'no_data' : null,
    workerJobId: text(row.worker_job_id),
    requestedBy: readAuthor(row.requested_by),
  }
}

function readAuthor(value: unknown): DataOpsJobAuthor {
  if (value === undefined) return 'not_served'
  if (value === null) return null
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? { id: value } : 'not_readable'
}

// What the worker wrote at the end wins: when the backend sends the job itself, it then
// writes `queued` over `completed`.
function readStatus(stored: unknown, output: unknown): DataOpsJobStatus {
  if (output !== undefined && output !== null) return output === 'completed' ? 'completed' : 'unknown'
  const status = text(stored)?.toLowerCase() ?? ''
  return KNOWN_STATUSES.has(status) ? status as DataOpsJobStatus : 'unknown'
}

function readScope(value: unknown): DataOpsJobScope | null {
  const scope = asRecord(value), type = text(scope?.scope_type)
  if (!scope || !type) return null
  return { type, ticker: text(scope.ticker), region: text(scope.region), seriesKey: text(scope.series_key), startDate: day(scope.start_date), endDate: day(scope.end_date) }
}

// The total is what the parts that were loaded asked for. A job that stopped halfway has none.
function readWithoutData(source: Record<string, unknown> | null): DataOpsJobWithoutData | null {
  const reasons = asRecord(source?.without_data)
  if (!reasons) return null
  const items = Object.entries(reasons).map(([name, reason]) => ({ name, reason: text(reason) })).sort((a, b) => a.name < b.name ? -1 : 1)
  if (items.length === 0) return null
  const parts = Array.isArray(source?.batch_results) ? source.batch_results.map(asRecord) : []
  const touched = (key: string) => new Set(parts.flatMap(part => Array.isArray(part?.[key]) ? part[key] as unknown[] : []))
  const series = touched('touched_series').size, total = touched('touched_symbols').size + series
  return { items, total: total >= items.length ? total : null, isSeries: series > 0 }
}

function readPreview(value: unknown): DataOpsJobPreview | null {
  const preview = asRecord(value)
  if (!preview) return null
  const symbols = preview.resolved_symbols
  return { symbols: Array.isArray(symbols) && symbols.every(symbol => typeof symbol === 'string') ? symbols : null,
    startDate: day(preview.start_date), endDate: day(preview.end_date), parts: count(preview.chunk_count) }
}

// A response without a job list, or with a row that has no id, is malformed: it
// throws instead of looking like an empty history.
export function parseDataOpsJobList(payload: unknown): DataOpsJob[] {
  const jobs = asRecord(payload)?.jobs
  if (!Array.isArray(jobs)) throw new Error('DATA_OPS_JOBS_INVALID')
  return sortNewestFirst(jobs.map(parseDataOpsJob))
}

export function sortNewestFirst(jobs: DataOpsJob[]): DataOpsJob[] {
  return [...jobs].sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt))
}

// The Rows column. A dry run counts nothing, and only a finished write says a number.
export function jobRows({ status, dryRun, rows, decision }: Pick<DataOpsJob, 'status' | 'dryRun' | 'rows'> & { decision?: DataOpsJobDecision }): { kind: 'number' | 'quiet' | 'missing'; show: string; note: string | null } {
  if (decision === 'reject') return { kind: 'quiet', show: 'None', note: null }
  if (dryRun === true) return { kind: 'quiet', show: 'Not counted', note: 'A dry run does not count rows.' }
  if (dryRun === null || status !== 'completed' || rows === null) return { kind: 'missing', show: 'Not known', note: status === 'completed' ? 'Completed. The number of rows is not known.' : null }
  return { kind: 'number', show: String(rows), note: rows === 0 ? 'Completed with 0 rows. Check the data.' : `Completed. The job reports ${rows} row${rows === 1 ? '' : 's'} written.` }
}

export const FAILED_WINDOW_DAYS = 8

// The failed jobs of the last days: a failed job stays failed, so without the window the
// count would never go down. A job without a date counts. `more` is true when the list
// was cut inside the window, so there may be others.
export function recentFailedJobs(jobs: DataOpsJob[], { now, limit }: { now: Date; limit: number }): { jobs: DataOpsJob[]; more: boolean } {
  const start = now.getTime() - FAILED_WINDOW_DAYS * 86_400_000
  const inWindow = (job: DataOpsJob) => timestamp(job.createdAt) === 0 || timestamp(job.createdAt) >= start
  return { jobs: sortNewestFirst(jobs).filter(job => job.status === 'failed' && inWindow(job)), more: jobs.length >= limit && jobs.every(inWindow) }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function firstText(...values: unknown[]): string | null {
  return values.map(text).find(value => value !== null) ?? null
}

function count(value: unknown): number | null {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null
}

function day(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

function timestamp(value: string | null): number {
  const time = value ? new Date(value).getTime() : NaN
  return Number.isNaN(time) ? 0 : time
}
