import MessageScreen from '@/components/shell/MessageScreen'
import { ShellData } from '@/components/shell/ShellContext'
import CopyButton from '@/components/ui/CopyButton'
import Duration from '@/components/ui/Duration'
import ErrorText from '@/components/ui/ErrorText'
import FactList from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import ObjectHeader from '@/components/ui/ObjectHeader'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/ui/ReadAgain'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import DryRunLink from '@/components/data/DryRunLink'
import { JobRows, JobSettings, partsFacts } from '@/components/data/JobFacts'
import TickerNames from '@/components/data/TickerNames'
import styles from '@/components/data/Data.module.css'
import { requireAdminUser } from '@/lib/admin-auth'
import { identifier } from '@/lib/admin-api/input'
import type { DataOpsJob } from '@/lib/data-ops-jobs'
import { copyJob } from '@/lib/data/dry-run'
import { canDryRun, jobSentence, jobTitle, jobView, needsDates, parseJobPage, tookSeconds } from '@/lib/data/jobs'
import { dayText } from '@/lib/data/names'
import { readState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { shortId } from '@/lib/ui/palette'

function readId(value: string): string | null {
  try { return identifier.parse(decodeURIComponent(value)) } catch { return null }
}

const NotFound = () => <MessageScreen><PromptPanel tone="empty" icon="minus" label="Not found" title="Job not found" description="No repair job has this id." action={<LinkButton href="/data/jobs">See all jobs</LinkButton>} /></MessageScreen>

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminUser()
  const id = readId((await params).id)
  if (id === null) return <NotFound />
  const reading = await readState('data-ops.jobs.detail', { params: { job_id: id } }, parseJobPage, admin)
  // It was answered: the status bar has nothing to say of it.
  if (reading.state === 'not_found') return <NotFound />
  const now = new Date().toISOString()
  return (
    <>
      <ShellData sources={[answerSource('job', 'Job', reading)]} />
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <Job {...reading.data} now={now} /> : <MessageScreen><Unread form="page" name="This job" reading={reading} /></MessageScreen>}
    </>
  )
}

function Job({ job, wroteNothing, now }: { job: DataOpsJob; wroteNothing: boolean; now: string }) {
  const view = jobView(job)
  const time = (value: string | null) => <Timestamp value={value} format="datetime" now={now} missing="not_recorded" />
  return (
    <ObjectPage
      header={<ObjectHeader
        name={jobTitle(job, now)} identifier={shortId(job.jobId)} context={<CopyButton text={job.jobId} subject="Job id" />} statuses={[view]} facts={view.status === 'normal' ? view.label : undefined}
        actions={<>{canDryRun(job) ? <DryRunLink values={copyJob(job)} job={job.jobId} variant="secondary">Dry run</DryRunLink> : null}<ReadAgain /></>}
      />}
      asideLabel="Times"
      aside={<PageSection title="Times"><FactList items={[
        { label: 'Created', value: time(job.createdAt) }, { label: 'Started', value: time(job.startedAt) }, { label: 'Finished', value: time(job.finishedAt) },
        { label: 'Took', value: <Duration seconds={tookSeconds(job, now)} />, mono: true }, { label: 'Read', value: <Timestamp value={now} format="time" now={now} /> },
      ]} /></PageSection>}
    >
      <PageSection title="Result">
        <p className={styles.result}>{jobSentence(job)}</p>
        {job.dryRun && job.status === 'completed' ? <DryRunResult job={job} wroteNothing={wroteNothing} />
          : <FactList items={[...partsFacts(job), { label: 'Rows', value: <JobRows job={job} />, mono: true }]} />}
      </PageSection>
      {job.status === 'failed' || job.errorMessage ? <PageSection title="Error">{job.errorMessage ? <ErrorText>{job.errorMessage}</ErrorText> : <MissingValue reason="not_recorded" />}</PageSection> : null}
      <PageSection title="Settings">
        <JobSettings job={job} now={now} />
        {needsDates(job) ? <p className={styles.note}>A new dry run needs its dates.</p> : null}
      </PageSection>
    </ObjectPage>
  )
}

/** What the repair would reach. */
function DryRunResult({ job: { preview, scope }, wroteNothing }: { job: DataOpsJob; wroteNothing: boolean }) {
  const symbols = preview?.symbols ?? null
  return (
    <>
      {wroteNothing ? <p className={styles.result}>It wrote nothing.</p> : null}
      <FactList items={[
        { label: 'Tickers', value: symbols?.length, mono: true },
        { label: 'Dates', value: preview?.startDate && preview.endDate ? rangeText(preview.startDate, preview.endDate) : null, mono: true },
        { label: 'Parts', value: preview?.parts, mono: true },
      ]} />
      {symbols?.length === 0 ? <p className={styles.note}>No ticker is covered.</p> : symbols ? <TickerNames symbols={symbols} /> : null}
      {scope?.type === 'ticker' ? <p className={styles.note}>This does not check that the ticker is active or suspended.</p> : null}
    </>
  )
}

/** Always with the year, once when it is the same. */
function rangeText(from: string, to: string): string {
  // Read from its own year, a day leaves the year out.
  const day = (date: string) => dayText(date)(date), year = (date: string) => date.slice(0, 4)
  return `${day(from)}${year(from) === year(to) ? '' : `, ${year(from)}`} to ${day(to)}, ${year(to)}`
}
