import { asRecord } from './payload'

// Pure rules for the data-ops repair jobs served by
// /v1/admin/analyst/data-ops/rebuild-jobs: list, states and retry.

export type DataOpsJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'unknown'

export type DataOpsJob = {
  jobId: string
  status: DataOpsJobStatus
  analysisType: string
  domain: string | null
  mode: string | null
  // null when the job does not say whether it was a dry run.
  dryRun: boolean | null
  scopeLabel: string | null
  createdAt: string | null
  startedAt: string | null
  finishedAt: string | null
  errorMessage: string | null
  workerJobId: string | null
  params: Record<string, unknown> | null
  result: Record<string, unknown> | null
}

const KNOWN_STATUSES: ReadonlySet<string> = new Set(['queued', 'running', 'completed', 'failed'])

// The backend refuses every repair of macro and release-calendar with 410 (ENG-1292),
// so only these domains can be repaired or retried (ENG-1298).
export const REPAIRABLE_DOMAINS = ['market', 'fundamentals', 'earnings'] as const

// wipe_rebuild deletes rows, so the backoffice neither creates nor repeats it.
export const REPAIR_MODES = ['rebuild_missing_only', 'rebuild_from_start_date'] as const

// Not series_key: for the repairable domains the worker ignores the key and takes
// every active symbol.
export const REPAIR_SCOPES = ['ticker', 'region', 'date_range', 'whole_domain'] as const

// Why a scope would reach other rows than the ones it names, or null when it is exact.
export function scopeRefusal(scope: Record<string, unknown> | null): string | null {
  if (!scope || !REPAIR_SCOPES.some(type => type === scope.scope_type)) return `scope.scope_type must be one of: ${REPAIR_SCOPES.join(', ')}.`
  if ((scope.scope_type === 'ticker') !== Boolean(scope.ticker)) return 'scope.ticker goes with the ticker scope, and only with it.'
  if ((scope.scope_type === 'region') !== Boolean(scope.region)) return 'scope.region goes with the region scope, and only with it.'
  if (scope.scope_type === 'date_range' && !(scope.start_date && scope.end_date)) return 'scope.start_date and scope.end_date are required for a date range.'
  return null
}

export function isRepairableDomain(domain: string | null): domain is typeof REPAIRABLE_DOMAINS[number] {
  return REPAIRABLE_DOMAINS.some(repairable => repairable === domain)
}

// Why a coverage day cannot be repaired from the calendar, or null when it can.
export function dayRepairRefusal(domain: string, dayStatus: string): string | null {
  if (!isRepairableDomain(domain)) return 'This domain is corrected only by its data-ops flow. The backend refuses repair jobs for it.'
  if (dayStatus !== 'missing') return 'Repair is only available for missing expected days.'
  return null
}

export function parseDataOpsJob(payload: unknown): DataOpsJob {
  const row = asRecord(payload)
  const jobId = text(row?.job_id)
  if (!row || !jobId) throw new Error('DATA_OPS_JOB_INVALID')
  const params = asRecord(row.params)
  const status = text(row.status)?.toLowerCase() ?? ''
  return {
    jobId,
    status: KNOWN_STATUSES.has(status) ? status as DataOpsJobStatus : 'unknown',
    analysisType: text(row.analysis_type) ?? 'unknown',
    // The backend stores the domain in upper case in `ticker`.
    domain: (text(params?.domain) ?? text(row.ticker))?.toLowerCase() ?? null,
    mode: text(params?.mode),
    dryRun: typeof params?.dry_run === 'boolean' ? params.dry_run : null,
    scopeLabel: text(params?.requested_scope_label),
    createdAt: text(row.created_at),
    startedAt: text(row.started_at),
    finishedAt: text(row.finished_at),
    errorMessage: text(row.error_message),
    workerJobId: text(row.worker_job_id),
    params,
    result: asRecord(row.result),
  }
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

// Only an active job can change by itself, so only it is worth reading again.
export function isJobActive(job: DataOpsJob): boolean {
  return job.status === 'queued' || job.status === 'running'
}

export function recentFailedJobs(jobs: DataOpsJob[], limit = 5): DataOpsJob[] {
  return sortNewestFirst(jobs).filter(job => job.status === 'failed').slice(0, limit)
}

// Why a job cannot be retried from the backoffice, or null when it can. A retry
// repeats the stored parameters, so it follows the rules of a new job: a stated
// mode, dry run and exact scope, and never a wipe.
export function retryRefusal(job: DataOpsJob): string | null {
  if (job.status !== 'failed') return 'Only failed jobs can be retried.'
  if (job.analysisType !== 'data_ops_rebuild') return 'This kind of job is retired.'
  if (!isRepairableDomain(job.domain)) return 'This domain cannot be repaired from the backoffice.'
  if (job.mode === null) return 'The job does not say which repair mode it used.'
  if (job.mode === 'wipe_rebuild') return 'A wipe job cannot be repeated from the backoffice.'
  if (!REPAIR_MODES.some(mode => mode === job.mode)) return 'The job used a repair mode the backoffice does not know.'
  if (job.dryRun === null) return 'The job does not say whether it was a dry run.'
  if (scopeRefusal(asRecord(job.params?.scope))) return 'The job does not have an exact scope, so a retry could reach every symbol.'
  return null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function timestamp(value: string | null): number {
  const time = value ? new Date(value).getTime() : NaN
  return Number.isNaN(time) ? 0 : time
}
