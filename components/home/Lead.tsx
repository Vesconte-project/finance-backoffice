import { ShellData } from '@/components/shell/ShellContext'
import { PhoneReading } from '@/components/operations/Reading'
import { SourceLines } from '@/components/operations/Notices'
import HomePage from '@/components/ui/HomePage'
import { TextLink } from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import ProblemList from '@/components/ui/ProblemList'
import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/ui/ReadAgain'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import type { OpsPipelines } from '@/lib/answers/ops-pipelines'
import { homeParts, homeProblems } from '@/lib/home/problems'
import { navigationCounts } from '@/lib/ops/counters'
import { headline } from '@/lib/ops/health'
import { readPipelines } from '@/lib/ops/shell-readings'
import { pipelineSources } from '@/lib/ops/sources'
import styles from './Home.module.css'

type Columns = Parameters<typeof HomePage>[0]['columns']

/** The title, the problems and the columns, which do not wait for them. */
export default async function Lead({ now, columns }: { now: string; columns: Columns }) {
  const pipelines = await readPipelines()
  const shell = <ShellData counts={navigationCounts({ pipelines })} sources={pipelineSources(pipelines)} />
  if (pipelines.state !== 'ok') return <>{shell}<HomePage title="Pipelines not verified" notices={<Unread form="line" name="Pipelines" reading={pipelines} />} columns={columns} /></>
  const { data } = pipelines
  return (
    <>
      {shell}
      <HomePage
        title={headline(data.pipelines, data).h1} parts={homeParts(data)} columns={columns}
        notices={<PhoneReading readAt={data.generated_at} now={now}><SourceLines answer={data} /></PhoneReading>}
        problems={<Problems answer={data} now={now} />}
      />
    </>
  )
}

function Problems({ answer, now }: { answer: OpsPipelines; now: string }) {
  const problems = homeProblems(answer, new Date(now))
  if (!problems.length && headline(answer.pipelines, answer).nothingVerified) return null
  if (!problems.length) return <div className={styles.band}><PromptPanel size="short" tone="empty" label="Pipelines" title="Nothing needs attention here" description="This covers pipelines only. The rest is below." /></div>
  return (
    <ProblemList items={problems.map(({ since: { at, served }, step: { label, href }, ...problem }) => ({
      ...problem,
      since: at ? <Timestamp value={at} format="time" now={now} /> : <MissingValue reason={served ? 'not_recorded' : 'not_known'} />,
      action: href ? <TextLink href={href}>{label}</TextLink> : <ReadAgain>{label}</ReadAgain>,
    }))} />
  )
}
