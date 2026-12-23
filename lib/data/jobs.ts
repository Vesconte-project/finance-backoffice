import { isRepairableDomain, jobRows, parseDataOpsJob, type DataOpsJob } from '../data-ops-jobs'
import { jobDomainName, regionName, type Name } from '../ops/names'
import { asRecord } from '../payload'
import { elapsedSeconds, type Clock } from '../ui/format'
import type { StatusView } from '../ui/status'
import { dayText } from './names'

// What the pages say of a repair job. Null always means that the job does not say.

export const JOBS_LIMIT = 300

export const jobView = ({ status }: DataOpsJob): StatusView => status === 'completed' ? { status: 'normal', label: 'Completed' } : { status }

export const domainOf = ({ domain }: DataOpsJob): Name | null => domain === null ? null : jobDomainName(domain)

const count = (value: number) => value.toLocaleString('en-US')

/** Without the dates. The worker takes a range of dates as the whole domain. */
export function scopeOf({ scope }: DataOpsJob): Name | null {
  if (scope?.type === 'ticker') return scope.ticker === null ? null : { text: scope.ticker, code: false }
  if (scope?.type === 'region') return regionName(scope.region)
  if (scope?.type === 'series_key') return scope.seriesKey === null ? null : { text: scope.seriesKey, code: true }
  return scope?.type === 'whole_domain' || scope?.type === 'date_range' ? { text: 'Every active ticker', code: false } : null
}

export function targetOf(job: DataOpsJob, now: Clock): string | null {
  const target = scopeOf(job), from = job.scope?.startDate
  return target && (from ? `${target.text} from ${dayText(now)(from)}` : target.text)
}

export const jobTitle = (job: DataOpsJob, now: Clock): string => `${domainOf(job)?.text ?? 'Domain not recorded'}, ${targetOf(job, now) ?? 'target not recorded'}`

const isSeries = ({ analysisType, scope }: DataOpsJob) => analysisType === 'data_ops_series_upsert' || scope?.type === 'series_key'

export function modeOf(job: DataOpsJob): string | null {
  if (job.dryRun) return 'Dry run'
  if (isSeries(job)) return 'Series update'
  if (job.dryRun === null) return null
  return job.mode === 'wipe_rebuild' ? 'Delete and reload' : 'Fetch again'
}

/** A running job is measured to the time of the reading. */
export const tookSeconds = ({ status, startedAt, finishedAt }: DataOpsJob, now: string): number | null => elapsedSeconds(startedAt, status === 'running' ? now : finishedAt)

/** A failed job whose worker may go on. One that received no data has ended. */
export const mayStillRun = ({ status, errorKind }: DataOpsJob): boolean => status === 'failed' && errorKind !== 'no_data'

export function jobSentence(job: DataOpsJob): string {
  if (job.suspended) return `No data was loaded. ${(job.scope?.type === 'ticker' && job.scope.ticker) || 'The ticker'} is suspended.`
  if (job.status === 'failed') return `See what this job covers.${mayStillRun(job) ? ' The first attempt may still be running.' : ''}`
  if (job.status === 'queued' || job.status === 'running') return 'This job has not finished.'
  return (job.status === 'completed' && jobRows(job).note) || 'The state of this job is not known.'
}

/** What the job got nothing for. Null when it does not say so, and until it ends: before that the worker has only gone through some parts. */
export const missingDataOf = ({ status, withoutData }: DataOpsJob): DataOpsJob['withoutData'] => status === 'completed' || status === 'failed' ? withoutData : null

export function withoutDataText(job: DataOpsJob): string | null {
  const missing = missingDataOf(job)
  if (missing === null) return null
  const { items: { length }, total } = missing
  return total === null ? `No data for ${count(length)}. The total is not known.` : `No data for ${count(length)} of ${count(total)}`
}

/** What is known of a failed job before the words of its error. */
export function failureLines({ status, errorKind, rowsDeleted }: DataOpsJob): string[] {
  if (status !== 'failed') return []
  return [
    ...(errorKind === 'no_data' ? ['No data was received.'] : []),
    ...(rowsDeleted ? [`${count(rowsDeleted)} ${rowsDeleted === 1 ? 'row was' : 'rows were'} deleted before this failed.`] : []),
  ]
}

/** A worker that did not answer in time is not an error: the job is queued, or its state is not known, and its message is not shown as one. */
export const workerNote = ({ status, errorKind }: DataOpsJob): string | null => (status === 'queued' || status === 'unknown') && errorKind === 'no_answer' ? 'The worker did not answer in time. The job may still start.' : null
export const hasError = ({ status, errorKind, errorMessage, errorWithheld }: DataOpsJob & { errorWithheld?: boolean }): boolean => status === 'failed' || ((errorMessage !== null || errorWithheld === true) && errorKind !== 'no_answer')

/** The parts of a write that ended. Null when there are none to speak of: a dry run, or a write that did not end. */
export function jobParts({ dryRun, status, preview, partsDone }: DataOpsJob): { done: number | null; all: number | null } | null {
  if (dryRun !== false || (status !== 'completed' && preview === null && partsDone === null)) return null
  return { done: partsDone, all: preview?.parts ?? null }
}

/** Whether the form can ask for the same settings without writing. */
export const canDryRun = (job: DataOpsJob): boolean => isRepairableDomain(job.domain) && job.mode !== 'wipe_rebuild' && !isSeries(job)

/** The form asks for the dates that the job does not have. */
export const needsDates = (job: DataOpsJob): boolean => canDryRun(job) && !(job.scope?.startDate && job.scope.endDate)

/** `errorWithheld`: the job has an error and the list does not carry it. */
export type ListedJob = DataOpsJob & { errorWithheld: boolean }

/** The error can be any text of the worker, so a list goes to the browser with that of its open job alone. */
export const onlyErrorOf = (jobs: readonly DataOpsJob[], open: string | null | undefined): ListedJob[] => jobs.map(job => {
  const errorWithheld = job.errorMessage !== null && job.jobId !== open
  return { ...job, errorMessage: errorWithheld ? null : job.errorMessage, errorWithheld }
})

/** `wroteNothing`: the worker itself said so at the end, not only the request. */
export function parseJobPage(payload: unknown): { job: DataOpsJob; wroteNothing: boolean } {
  const output = asRecord(asRecord(asRecord(payload)?.result)?.output)
  return { job: parseDataOpsJob(payload), wroteNothing: output?.dry_run === true }
}
