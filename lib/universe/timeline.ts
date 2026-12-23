import type { DataOpsJob } from '../data-ops-jobs'
import { jobDomainName } from '../ops/names'
import type { StatusView } from '../ui/status'
import type { Lifecycle } from './ticker-answers'
import { dayText, reasonText } from './ticker'

// What happened to one ticker, in the words of the page: repair jobs that name it, and its
// suspensions.

export const JOBS_LIMIT = 300

/** `code` goes after the text, in Mono. */
export type TickerEvent = { key: string; at: string | null; text: string; code?: string; status?: StatusView; job?: string }

export const jobsOf = (jobs: readonly DataOpsJob[], symbol: string): DataOpsJob[] => jobs.filter(({ scope }) => scope?.type === 'ticker' && scope.ticker?.toUpperCase() === symbol)
/** They may be about this ticker. */
export const jobsWithoutTarget = (jobs: readonly DataOpsJob[]): number => jobs.filter(({ scope }) => !scope || (scope.type === 'ticker' && !scope.ticker)).length

const domainOf = ({ domain }: DataOpsJob) => domain ? jobDomainName(domain).text : 'Unknown domain'

function outcome({ status, suspended, dryRun, rows, decision }: DataOpsJob): string {
  if (decision === 'reject') return 'rejected'
  // Only the data page says if the prices are back.
  if (decision !== null && status === 'completed') return 'ended, result not known here'
  if (suspended) return 'loaded nothing, the ticker is suspended'
  if (status === 'unknown') return 'state not known'
  if (status !== 'completed' || dryRun === null) return status
  if (dryRun) return 'completed, rows not counted'
  return rows === null ? 'completed, rows not known' : `completed with ${rows} row${rows === 1 ? '' : 's'}`
}

const JOB_MARKS: Partial<Record<DataOpsJob['status'], StatusView>> = { failed: { status: 'failed' }, running: { status: 'running' }, queued: { status: 'queued' }, unknown: { status: 'unknown' } }

const jobEvent = (job: DataOpsJob): TickerEvent => ({ key: job.jobId, at: job.createdAt, job: job.jobId, status: job.suspended ? undefined : JOB_MARKS[job.status],
  text: `${domainOf(job)} ${job.decision !== null ? 'restoration' : job.dryRun === null ? 'job' : job.dryRun ? 'dry run' : 'repair'} ${outcome(job)}` })

/** The words beside a job in the relations. Only a dry run says what it is. */
export function jobNote(job: DataOpsJob): { label: string; note: string } {
  const done = job.dryRun && job.status === 'completed' && !job.suspended ? 'completed' : outcome(job).replace(' with ', ', ')
  return { label: domainOf(job), note: job.dryRun ? `Dry run, ${done}` : done[0].toUpperCase() + done.slice(1) }
}

const ORIGINS = new Map([['automatic_inferred', 'Automatic'], ['not_recorded', 'Origin not recorded']])

function suspensionText({ outcome, reason, reviewBy }: Lifecycle['events'][number], now: string): string {
  const review = `Review by ${dayText(reviewBy, now) ?? 'a date not recorded'}.`, why = reasonText(reason)
  switch (outcome) {
    case 'suspended': return `Suspended. ${['Not recorded', 'Not recognised'].includes(why) ? `Reason ${why.toLowerCase()}` : why}. ${review}`
    case 'suspension_renewed': return `Suspension renewed. ${review}`
    case 'reinstated': return 'Reinstated.'
    case 'reinstatement_failed': return 'Reinstatement failed. Still suspended.'
    case 'suspension_failed': return 'Suspension failed.'
    default: return 'Registry change not recognised.'
  }
}

const STARTED = new Map([['suspend', 'Suspension'], ['reinstate', 'Reinstatement']])

export function tickerEvents({ jobs, lifecycle, symbol, now }: { jobs: readonly DataOpsJob[] | null; lifecycle: Lifecycle | null; symbol: string; now: string }): TickerEvent[] {
  const events: TickerEvent[] = [
    ...jobsOf(jobs ?? [], symbol).map(jobEvent),
    ...(lifecycle?.events ?? []).map(event => ({ key: event.key, at: event.at, text: `${suspensionText(event, now)} ${ORIGINS.get(event.origin) ?? 'Origin not known'}.`, code: event.failure ?? undefined })),
    ...(lifecycle?.running ?? []).map(({ key, at, action }) => ({ key, at, text: `${STARTED.get(action) ?? 'Registry change'} started, no end recorded`, status: { status: 'unknown' } as const })),
  ]
  const time = ({ at }: TickerEvent) => at ? Date.parse(at) || 0 : 0
  return events.sort((a, b) => time(b) - time(a))
}
