import ErrorText from '@/components/ui/ErrorText'
import FactList, { type Fact } from '@/components/ui/FactList'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import Timestamp from '@/components/ui/Timestamp'
import { jobRows, type DataOpsJob } from '@/lib/data-ops-jobs'
import { failureLines, jobParts, modeOf, scopeOf } from '@/lib/data/jobs'
import { shortId } from '@/lib/ui/palette'
import styles from './Data.module.css'

export function JobRows({ job }: { job: DataOpsJob }) {
  const { kind, show } = jobRows(job)
  return kind === 'number' ? show : kind === 'quiet' ? <QuietFact fact={show === 'None' ? 'None' : 'Not counted'} /> : <MissingValue reason="not_known" />
}

/** What is known of the failure, and then the words of the worker. `withheld`: they are only on the page of the job. */
export function JobError({ job, withheld = false }: { job: DataOpsJob; withheld?: boolean }) {
  return (
    <>
      {failureLines(job).map(line => <p key={line} className={styles.failure}>{line}</p>)}
      {job.errorMessage ? <ErrorText>{job.errorMessage}</ErrorText> : withheld ? 'The error is on the job page.' : <MissingValue reason="not_recorded" />}
    </>
  )
}

/** An internal id, never a name nor an email. */
function JobAuthor({ job: { requestedBy: author } }: { job: DataOpsJob }) {
  if (author === null) return <MissingValue reason="not_recorded" />
  if (author === 'not_served') return <MissingValue reason="not_available" label="Not on this backend yet" />
  if (author === 'not_readable') return <MissingValue reason="not_known" label="Not readable" />
  return <span className={styles.mono} title={author.id}>{shortId(author.id)}</span>
}

const SCOPES: Record<string, string> = { ticker: 'Ticker', region: 'Region', series_key: 'Series' }

/** What was asked for. A date that was not given is never the one the worker would use. */
export function JobSettings({ job, now, whole }: { job: DataOpsJob; now: string; /** With the rows and the id, for a panel. */ whole?: boolean }) {
  const { dryRun, decision, scope, jobId, requestedBy } = job, target = scopeOf(job)
  const day = (label: string, value: string | null | undefined): Fact => ({ label, value: value && <Timestamp value={value} format="day" now={now} withYear />, missing: 'not_recorded' })
  return (
    <FactList items={[
      { label: 'Writes', value: decision === 'reject' ? 'Nothing' : decision === 'not_known' || dryRun === null ? null : dryRun ? 'Nothing' : 'Live' },
      ...(decision === null ? [] : [{ label: 'Decision', value: decision === 'approve' ? 'Approved' : decision === 'reject' ? 'Rejected' : null }]),
      { label: 'Mode', value: modeOf(job) },
      // The days of a restoration are in its plan.
      ...(decision === null ? [day('From', scope?.startDate), day('To', scope?.endDate)] : []),
      { label: SCOPES[scope?.type ?? ''] ?? 'Target', value: target?.text, missing: 'not_recorded', mono: target?.code || scope?.type === 'ticker' },
      { label: 'Requested by', value: <JobAuthor job={job} />, copy: requestedBy !== null && typeof requestedBy === 'object' ? requestedBy.id : undefined },
      ...(whole ? [...partsFacts(job), { label: 'Rows', value: <JobRows job={job} />, mono: true }, { label: 'Job id', value: <span title={jobId}>{shortId(jobId)}</span>, copy: jobId, mono: true }] : []),
    ]} />
  )
}

export function partsFacts(job: DataOpsJob): Fact[] {
  const parts = jobParts(job)
  if (!parts) return []
  const known = parts.done !== null && parts.all !== null
  return [{ label: 'Parts', value: known ? `${parts.done} of ${parts.all}${parts.done! < parts.all! ? '. Some parts failed.' : ''}` : null }]
}
