import { cache } from 'react'
import { TextLink } from '@/components/ui/LinkButton'
import PageSection from '@/components/ui/PageSection'
import Relations, { type Relation } from '@/components/ui/Relations'
import Timeline from '@/components/ui/Timeline'
import { UnreadText } from '@/components/ui/UnreadPanel'
import { parseDataOpsJobList } from '@/lib/data-ops-jobs'
import { statusOf } from '@/lib/ops/health'
import { exchangeName } from '@/lib/ops/names'
import { pipelineName } from '@/lib/ops/pipelines'
import { readState, type ReadFailure } from '@/lib/ops/read'
import { readPipelines } from '@/lib/ops/shell-readings'
import { dayText, onlyEntry, type TickerReadings } from '@/lib/universe/ticker'
import { parseLifecycle } from '@/lib/universe/ticker-answers'
import { tickerHref } from '@/lib/universe/tickers'
import { jobNote, JOBS_LIMIT, jobsOf, jobsWithoutTarget, tickerEvents } from '@/lib/universe/timeline'
import Unread from '@/components/ui/Unread'
import styles from './Tickers.module.css'

// What names this ticker: its repair jobs, its suspensions and its other listings. No field ties
// a run of a pipeline to one ticker, so none is said to have written its data.

const readJobs = cache(() => readState('data-ops.jobs.list', { query: { limit: JOBS_LIMIT } }, parseDataOpsJobList))
const jobHref = (id: string) => `/data/jobs?selected=${encodeURIComponent(id)}`

type Props = { symbol: string; now: string }

/** `cursor`: where the suspensions start, after the link to older ones. */
export async function TimelinePart({ symbol, cursor, now }: Props & { cursor: string | null }) {
  const [jobs, lifecycle] = await Promise.all([readJobs(), readState('tickers.lifecycle', { query: { symbol, cursor, limit: 100 } }, parseLifecycle)])
  const history = lifecycle.state === 'ok' ? lifecycle.data : null, unnamed = jobs.state === 'ok' ? jobsWithoutTarget(jobs.data) : 0
  const events = tickerEvents({ jobs: jobs.state === 'ok' ? jobs.data : null, lifecycle: history, symbol, now })
  const older = jobs.state === 'ok' && jobs.data.length >= JOBS_LIMIT ? 'Older jobs may exist' : undefined
  const none = jobs.state === 'ok' ? `No repair job names ${symbol}.` : 'No event was read.'
  return (
    <PageSection title="Timeline" note={history ? `Repair jobs and suspensions for ${symbol}` : `Repair jobs that name ${symbol}`}>
      <div className={styles.stack}>
        <div>
          <Timeline
            now={now} empty={none} more={older}
            events={events.map(({ key, at, text, code, status, job }) => ({ key, at, status, text: code ? <>{text} <span className={styles.mono}>{code}</span></> : text, link: job ? { href: jobHref(job), label: 'Repair job' } : undefined }))}
          />
          {unnamed ? <p className={styles.quiet}>{unnamed === 1 ? '1 job does not say which ticker it is for.' : `${unnamed} jobs do not say which ticker they are for.`}</p> : null}
          {history && !history.events.length && !cursor ? <p className={styles.quiet}>No suspension is recorded. Records start when the log was created.</p> : null}
          {history?.runningCut ? <p className={styles.quiet}>More changes may be in progress.</p> : null}
          {history?.next ? <p className={styles.quiet}><TextLink href={`${tickerHref(symbol)}?cursor=${encodeURIComponent(history.next)}`}>Older suspensions</TextLink></p> : null}
          {cursor ? <p className={styles.quiet}><TextLink href={tickerHref(symbol)}>Newest suspensions</TextLink></p> : null}
        </div>
        {jobs.state === 'ok' ? null : <Unread form="line" name="Repair jobs" reading={jobs} />}
        {lifecycle.state === 'ok' ? null : <Unread form="line" name="Suspension history" reading={lifecycle} />}
      </div>
    </PageSection>
  )
}

export async function RelationsPart({ symbol, readings, now }: Props & { readings: TickerReadings }) {
  const [pipelines, jobs] = await Promise.all([readPipelines(), readJobs()])
  const { summary } = readings, region = (summary.state === 'ok' ? summary.data.asset?.region : null) ?? onlyEntry(readings)?.region ?? null
  const row = pipelines.state === 'ok' && region ? pipelines.data.pipelines.find(({ key }) => key === `market-daily.${region}`) : undefined
  const listings = summary.state === 'ok' ? summary.data.listings : null
  const items: Relation[] = [
    ...(row ? [{ relation: 'Prices for this region', href: `/operations?selected=${encodeURIComponent(row.key)}`, label: pipelineName(row.key), status: statusOf(row) }] : []),
    ...(jobs.state === 'ok' ? jobsOf(jobs.data, symbol) : []).toSorted((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).slice(0, 2).map(job => {
      const { label, note } = jobNote(job)
      return { relation: `Repair job, ${dayText(job.createdAt, now) ?? 'date not recorded'}`, href: jobHref(job.jobId), label: `${label}, ${symbol}`, note }
    }),
    // This ticker is one of the listings of its company.
    ...(listings ?? []).filter(listing => listing.symbol !== symbol).map(({ symbol: other, exchange, mic, country }) => ({
      relation: 'Same company', href: tickerHref(other), label: other, mono: true, note: `${exchangeName({ mic, exchange })?.text ?? 'Exchange not recorded'}, ${country ?? 'country not recorded'}` })),
  ]
  const unread: { name: string; reading: ReadFailure }[] = [
    ...(pipelines.state === 'ok' ? [] : [{ name: 'Pipelines', reading: pipelines }]), ...(jobs.state === 'ok' ? [] : [{ name: 'Repair jobs', reading: jobs }]),
    ...(summary.state === 'ok' || summary.state === 'not_found' ? [] : [{ name: 'Other listings', reading: summary }])]
  // The summary was answered, and without them.
  const unlisted = (summary.state === 'ok' && !listings) || summary.state === 'not_found'
  return (
    <PageSection title="Relations">
      <Relations items={items} />
      {unread.map(item => <p key={item.name} className={styles.quiet}><UnreadText {...item} /></p>)}
      {unlisted ? <p className={styles.quiet}>Other listings not known.</p> : null}
      {items.length || unread.length || unlisted ? null : <p className={styles.quiet}>No related object is recorded.</p>}
    </PageSection>
  )
}
