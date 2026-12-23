import { redirect } from 'next/navigation'
import { ShellData } from '@/components/shell/ShellContext'
import Duration from '@/components/ui/Duration'
import LinkButton from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import Pagination from '@/components/ui/Pagination'
import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/ui/ReadAgain'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import type { Column } from '@/components/ui/table-view'
import { pageOf } from '@/components/data/BatchPages'
import DryRunForm, { type JobCopies } from '@/components/data/DryRunForm'
import { DryRunButton } from '@/components/data/DryRunLink'
import { JobError, JobRows, JobSettings } from '@/components/data/JobFacts'
import styles from '@/components/data/Data.module.css'
import { requireAdminUser } from '@/lib/admin-auth'
import { isPermitted, OPERATIONS } from '@/lib/admin-api/operations'
import { parseDataOpsJobList, type DataOpsJob } from '@/lib/data-ops-jobs'
import { copyJob } from '@/lib/data/dry-run'
import { cutHref } from '@/lib/data/history-cut-view'
import { canDryRun, cutOf, domainOf, hasError, JOBS_LIMIT, jobSentence, jobTitle, jobView, mayStillRun, modeOf, needsDates, onlyErrorOf, targetOf, tookSeconds, withoutDataText, workerNote, type ListedJob } from '@/lib/data/jobs'
import { navigationCounts } from '@/lib/ops/counters'
import { readState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { environmentName } from '@/lib/ui/environment'
import { matchesFilters, readFilters, type FilterSpec } from '@/lib/ui/filters'
import { readOffset } from '@/lib/ui/pagination'
import { waitsOf } from '@/lib/ui/unread'

type Search = Record<string, string | string[] | undefined>
const PAGE_ROWS = 25

export default async function JobsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requireAdminUser()
  const params = await searchParams
  const get = (name: string) => { const value = params[name]; return (Array.isArray(value) ? value[0] : value) ?? null }
  // The address for the other pages. The list keeps its open form in `view`.
  if (get('new') === '1') {
    const rest = Object.entries(params).flatMap(([name, value]) => name === 'new' || name === 'view' || value === undefined ? [] : [value].flat().map(item => [name, item]))
    redirect(`/data/jobs?${new URLSearchParams([['view', 'new'], ...rest])}`)
  }

  const reading = await readState('data-ops.jobs.list', { query: { limit: JOBS_LIMIT } }, parseDataOpsJobList, admin)
  const clock = new Date(), now = clock.toISOString()
  const jobs = reading.state === 'ok' ? reading.data : [], cut = jobs.length >= JOBS_LIMIT
  const failures = jobs.filter(({ status }) => status === 'failed').length, read = reading.state === 'ok'
  const spec: FilterSpec = {
    search: { param: 'q', label: 'Filter jobs', placeholder: 'Ticker, region or id' },
    segments: { param: 'state', label: 'Show', options: [{ value: 'all', label: 'All', count: read ? jobs.length : null }, { value: 'failed', label: 'Failed', count: read ? failures : null }] },
  }
  const values = readFilters(spec, { get })
  const found = jobs.filter(job => matchesFilters(spec, values, {
    text: [jobTitle(job, now), job.domain, job.scope?.region, job.jobId].join(' '), values: { state: job.status === 'failed' ? ['failed'] : [] },
  }))
  // A link to one job opens the page of the list that has it.
  const at = params.offset === undefined ? found.findIndex(({ jobId }) => jobId === get('selected')) : -1
  const offset = at < 0 ? readOffset(params.offset) : Math.floor(at / PAGE_ROWS) * PAGE_ROWS
  const page = pageOf(found, offset), firstFailed = page.find(({ status }) => status === 'failed')?.jobId
  const rows = onlyErrorOf(page, get('view') === 'new' ? null : get('selected') || firstFailed)
  const copied = [...rows, ...jobs.filter(({ jobId }) => jobId === get('job'))].filter(canDryRun)
  const copies: JobCopies = Object.fromEntries(copied.map(job => [job.jobId, { values: copyJob(job), mayRun: mayStillRun(job) }]))

  const failed = !read ? <Unread form="page" name="Repair jobs" reading={reading} />
    : values.state === 'failed' && !values.q && failures === 0 && jobs.length > 0
      ? <PromptPanel tone="empty" label="None" title="No failed jobs" description={cut ? `None of the newest ${JOBS_LIMIT} jobs has failed.` : 'None of the jobs read has failed.'} /> : null
  return (
    <>
      <ShellData sources={[answerSource('jobs', 'Jobs', reading)]} counts={navigationCounts({ jobs: { reading, now: clock, limit: JOBS_LIMIT } })} />
      <WaitAndRead readings={[reading]} />
      <ListPage
        mode="server" caption="Repair jobs, newest first" filters={spec} toolbarActions={<><ReadAgain waits={waitsOf([reading])} /><DryRunButton bare /></>}
        notices={isPermitted('data-ops.jobs.create', admin.permissions) ? undefined
          : <PromptPanel size="line" tone="warning" title="You can’t start a dry run." description={<code className={styles.mono}>{OPERATIONS['data-ops.jobs.create'].permissions.join(', ')}</code>} />}
        columns={columnsAt(now)} rows={rows} rowKey={({ jobId }) => jobId} rowHref={({ jobId }) => `/data/jobs/${encodeURIComponent(jobId)}`} panel={job => <JobPanel job={job} now={now} />}
        openFirst={firstFailed}
        views={{ new: <DryRunForm copies={copies} environment={environmentName()} now={now} /> }}
        failed={failed} empty={<PromptPanel tone="empty" label="Empty" title="No repair jobs" description="No repair job was found." action={<DryRunButton />} />}
        footer={<Pagination mode="offset" offset={offset} limit={PAGE_ROWS} count={rows.length} total={found.length} note={<>
          {cut ? `Counts are of the newest ${JOBS_LIMIT}. Older jobs may exist. ` : null}Read <Timestamp value={now} format="time" now={now} />. A job’s state may be out of date.
        </>} />}
      />
    </>
  )
}

const columnsAt = (now: string): Column<DataOpsJob>[] => [
  { key: 'state', label: 'State', width: 120, phone: 'badge', render: job => <StatusBadge {...jobView(job)} /> },
  { key: 'domain', label: 'Domain', width: 124, strong: true, rowHeader: true, phone: 'title', render: job => {
    const domain = domainOf(job)
    return <>{domain ? <span className={domain.code ? styles.mono : undefined}>{domain.text}</span> : <MissingValue reason="not_recorded" />}<span className={styles.onPhone}>, {targetOf(job, now) ?? 'target not recorded'}</span></>
  } },
  { key: 'target', label: 'Target', phone: 'hidden', render: job => { const target = targetOf(job, now); return target ? <span title={target}>{target}</span> : <MissingValue reason="not_recorded" /> } },
  { key: 'mode', label: 'Mode', width: 128, hideBelow: 840, muted: true, phone: 'start', phoneLabel: '', render: modeOf },
  { key: 'created', label: 'Created', width: 120, mono: true, phone: 'end', phoneLabel: '', render: ({ createdAt }) => <Timestamp value={createdAt} format="datetime" now={now} missing="not_recorded" /> },
  { key: 'took', label: 'Took', width: 88, mono: true, phone: 'start', phoneLabel: 'Took', render: job => <Duration seconds={tookSeconds(job, now)} /> },
  { key: 'rows', label: 'Rows', width: 104, align: 'end', mono: true, phone: 'end', phoneLabel: 'Rows', render: job => <JobRows job={job} /> },
]

function JobPanel({ job, now }: { job: ListedJob; now: string }) {
  const { jobId, createdAt } = job, again = canDryRun(job), cut = cutOf(job), notes = [workerNote(job), withoutDataText(job)].filter(note => note !== null)
  return (
    <SidePanel
      title={jobTitle(job, now)} status={jobView(job)} meta={<>created <Timestamp value={createdAt} format="datetime" now={now} missing="not_recorded" /></>}
      next={{ text: jobSentence(job), action: <LinkButton variant="primary" href={`/data/jobs/${encodeURIComponent(jobId)}`}>Open job</LinkButton>,
        secondary: again ? <DryRunButton job={jobId}>Dry run</DryRunButton> : cut ? <LinkButton href={cutHref(cut)}>See the cut</LinkButton> : null }}
    >
      {needsDates(job) ? <p className={styles.listNote}>A new dry run needs its dates.</p> : null}
      {notes.map(note => <p key={note} className={styles.listNote}>{note}</p>)}
      {hasError(job) ? <PanelSection title="Error"><JobError job={job} withheld={job.errorWithheld} /></PanelSection> : null}
      <PanelSection title="Settings"><JobSettings job={job} now={now} whole /></PanelSection>
    </SidePanel>
  )
}
