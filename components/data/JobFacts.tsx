import FactList, { type Fact } from '@/components/ui/FactList'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import Timestamp from '@/components/ui/Timestamp'
import { jobRows, type DataOpsJob } from '@/lib/data-ops-jobs'
import { jobParts, modeOf, scopeOf } from '@/lib/data/jobs'
import { shortId } from '@/lib/ui/palette'

export function JobRows({ job }: { job: DataOpsJob }) {
  const { kind, show } = jobRows(job)
  return kind === 'number' ? show : kind === 'quiet' ? <QuietFact fact="Not counted" /> : <MissingValue reason="not_known" />
}

const SCOPES: Record<string, string> = { ticker: 'Ticker', region: 'Region', series_key: 'Series' }

/** What was asked for. A date that was not given is never the one the worker would use. */
export function JobSettings({ job, now, whole }: { job: DataOpsJob; now: string; /** With the rows and the id, for a panel. */ whole?: boolean }) {
  const { dryRun, scope, jobId } = job, target = scopeOf(job)
  const day = (label: string, value: string | null | undefined): Fact => ({ label, value: value && <Timestamp value={value} format="day" now={now} withYear />, missing: 'not_recorded' })
  return (
    <FactList items={[
      { label: 'Writes', value: dryRun === null ? null : dryRun ? 'Nothing' : 'Live' },
      { label: 'Mode', value: modeOf(job) },
      day('From', scope?.startDate), day('To', scope?.endDate),
      { label: SCOPES[scope?.type ?? ''] ?? 'Target', value: target?.text, missing: 'not_recorded', mono: target?.code || scope?.type === 'ticker' },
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
